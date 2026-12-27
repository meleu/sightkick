import {
  MouseEvent,
  RefObject,
  createRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { cn } from '../../cn';
import { measureBox } from '../../../chart-parser/renderer';
import { RenderData } from '../../../chart-parser/types';
import { Engine } from '../../services/engine';
import { Song } from '../../../types';
import { Reference } from './Reference';
import { PAPER_MARGIN } from './fit';
import { PracticeRange, SheetFit } from '../../types';
import {
  MeasureClickIntent,
  ModePolicy,
  measureClickIntent,
} from '../../modes';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRepeat, faXmark } from '@fortawesome/free-solid-svg-icons';
import { IconButton } from '../IconButton';
import { FOCUS_MARGIN_RATIO } from '../../services/engine/constants';
import {
  getScrollParent,
  scrollIntoViewUnlessShown,
} from '../../services/engine/helpers';

export interface SheetMusicProps {
  engine: Engine | undefined;
  songData: Song;
  renderData: RenderData[];
  vexflowContainerRef: RefObject<HTMLDivElement | null>;
  isDev: boolean;
  policy: ModePolicy;
  practiceRange?: PracticeRange;
  focusIndex?: number;
  /** A Measure to scroll into view each time it changes, unless it is shown. */
  revealIndex?: number;
  isLooping?: boolean;
  /**
   * Called when the drummer chooses or clears the Loop. Pass the same object
   * back as `practiceRange`: that is how a second tap knows it extends the Loop
   * the first one started.
   */
  onPracticeRangeChange?: (range?: PracticeRange) => void;
  /** Whether the Edit toggle is on. */
  isEditing?: boolean;
  /** Called when a click on a Measure means play from it or edit it. */
  onMeasureClick: (
    intent: Exclude<MeasureClickIntent, 'loop'>,
    index: number,
    event: MouseEvent,
  ) => void;
  enableColors: boolean;
  showReference: boolean;
  zoom: number;
  /** How `renderData` was fitted to the screen, unless its size is fixed. */
  fit?: SheetFit;
}

/** The Loop between two Measures, whichever comes first. */
const rangeBetween = (a: number, b: number): PracticeRange => ({
  start: Math.min(a, b),
  end: Math.max(a, b),
});

export function SheetMusic({
  engine,
  songData,
  renderData,
  vexflowContainerRef,
  isDev,
  policy,
  practiceRange,
  focusIndex,
  revealIndex,
  isLooping,
  onPracticeRangeChange,
  isEditing = false,
  onMeasureClick,
  showReference,
  enableColors,
  zoom,
  fit,
}: SheetMusicProps) {
  const cursorRef = useRef<HTMLDivElement>(null);
  const highlightsRef = useMemo(
    () => renderData.map(() => createRef<HTMLDivElement>()),
    [renderData],
  );
  const clickIntent = measureClickIntent(policy, {
    isLooping: isLooping ?? false,
    isDev,
    isEditing,
  });
  const dragAnchorRef = useRef<number | undefined>(undefined);
  /** The input that last pressed a Measure. */
  const pointerTypeRef = useRef<string | undefined>(undefined);
  /** The Loop started by the last tap, until another tap extends it. */
  const tappedRangeRef = useRef<PracticeRange | undefined>(undefined);
  const handleMeasureMouseDown = useCallback(
    (index: number) => {
      // Browsers follow a tap with mouse events, but a tap isn't a drag.
      if (clickIntent !== 'loop' || pointerTypeRef.current === 'touch') {
        return;
      }

      dragAnchorRef.current = index;
      onPracticeRangeChange?.({ start: index, end: index });
    },
    [clickIntent, onPracticeRangeChange],
  );
  const handleMeasureMouseEnter = useCallback(
    (index: number) => {
      const anchor = dragAnchorRef.current;

      if (anchor === undefined) {
        return;
      }

      onPracticeRangeChange?.(rangeBetween(anchor, index));
    },
    [onPracticeRangeChange],
  );
  const handleMeasureTap = useCallback(
    (index: number) => {
      const tapped = tappedRangeRef.current;

      // A Loop changed in any other way since is a new object, so the next tap
      // starts over.
      if (tapped !== undefined && tapped === practiceRange) {
        tappedRangeRef.current = undefined;
        onPracticeRangeChange?.(rangeBetween(tapped.start, index));

        return;
      }

      const range = { start: index, end: index };

      tappedRangeRef.current = range;
      onPracticeRangeChange?.(range);
    },
    [practiceRange, onPracticeRangeChange],
  );

  useEffect(() => {
    const endDrag = () => {
      dragAnchorRef.current = undefined;
    };

    window.addEventListener('mouseup', endDrag);

    return () => window.removeEventListener('mouseup', endDrag);
  }, []);

  useEffect(() => {
    engine?.setRendererRefs({
      cursorEl: cursorRef.current ?? undefined,
      highlightEls: highlightsRef.map((ref) => ref.current ?? undefined),
      fit,
    });
  }, [engine, renderData, highlightsRef, fit]);

  /**
   * Scrolls a Measure to the middle of the sheet unless it is shown at least
   * `marginRatio` of the sheet's height inside its edges. Returns whether the
   * Measure is drawn.
   */
  const scrollMeasureIntoView = useCallback(
    (index: number, marginRatio: number) => {
      const el = highlightsRef[index]?.current ?? undefined;
      const container = getScrollParent(el);

      if (el && container) {
        scrollIntoViewUnlessShown(el, container, marginRatio);
      }

      return el !== undefined;
    },
    [highlightsRef],
  );

  useEffect(() => {
    if (focusIndex !== undefined) {
      scrollMeasureIntoView(focusIndex, FOCUS_MARGIN_RATIO);
    }
  }, [focusIndex, scrollMeasureIntoView]);

  // The sheet is redrawn on every edit, so only a new revealIndex scrolls:
  // the drummer may have scrolled away from the open Measure on purpose.
  const revealedIndexRef = useRef<number | undefined>(undefined);
  const revealedFitRef = useRef(fit);

  useEffect(() => {
    // Fitting the sheet to another width, as when a device rotates, moves the
    // open Measure, so it is revealed again.
    if (
      revealIndex === revealedIndexRef.current &&
      fit === revealedFitRef.current
    ) {
      return;
    }

    // A margin of 0 scrolls only when the Measure is at least partly hidden.
    if (revealIndex === undefined || scrollMeasureIntoView(revealIndex, 0)) {
      revealedIndexRef.current = revealIndex;
      revealedFitRef.current = fit;
    }
  }, [revealIndex, fit, scrollMeasureIntoView]);

  const measureHighlights = useMemo(() => {
    const isSelected = (index: number) =>
      isLooping &&
      practiceRange !== undefined &&
      index >= practiceRange.start &&
      index <= practiceRange.end;
    const isSameRow = (a: number, b: number) =>
      renderData[a] !== undefined &&
      renderData[b] !== undefined &&
      renderData[a].yOffset === renderData[b].yOffset;

    return renderData.map((measureData, index) => {
      const { top, left, width, height } = measureBox(measureData);
      const selected = isSelected(index);
      const focused =
        index === focusIndex &&
        (isLooping ? practiceRange === undefined : true);
      const mergeLeft =
        selected && isSelected(index - 1) && isSameRow(index, index - 1);
      const mergeRight =
        selected && isSelected(index + 1) && isSameRow(index, index + 1);

      return (
        <div
          key={index}
          ref={highlightsRef[index]}
          data-testid="measure-overlay"
          data-measure-index={index}
          data-focused={focused ? 'true' : undefined}
          data-selected={selected ? 'true' : undefined}
          style={{
            top,
            left: left - 5,
            width: width + 10,
            height,
          }}
          className={cn(
            'absolute z-[-3] rounded-[11px] border-0 bg-transparent',
            {
              'bg-accent-soft-bg-solid border-2! border-accent-bright!':
                selected,
              'border-l-0! rounded-l-none': mergeLeft,
              'border-r-0! rounded-r-none': mergeRight,
              'bg-accent-medium-bg shadow-accent-soft border border-accent-soft-border z-[-1]!':
                focused,
            },
            clickIntent !== undefined &&
              'cursor-pointer hover:bg-accent-medium-bg hover:shadow-accent-soft hover:border hover:border-accent-soft-border hover:z-[-1]',
          )}
          onPointerDown={(event) => {
            pointerTypeRef.current = event.pointerType;
          }}
          onMouseDown={() => handleMeasureMouseDown(index)}
          onMouseEnter={() => handleMeasureMouseEnter(index)}
          onClick={(event) => {
            if (clickIntent === 'play-from-here' || clickIntent === 'edit') {
              onMeasureClick(clickIntent, index, event);
            } else if (
              clickIntent === 'loop' &&
              pointerTypeRef.current === 'touch'
            ) {
              // A finger that scrolls the sheet never clicks.
              handleMeasureTap(index);
            }
          }}
        />
      );
    });
  }, [
    isLooping,
    renderData,
    highlightsRef,
    clickIntent,
    onMeasureClick,
    practiceRange,
    focusIndex,
    handleMeasureMouseDown,
    handleMeasureMouseEnter,
    handleMeasureTap,
  ]);

  return (
    <div
      // Centred by its margins, which leave the left edge within reach when the
      // zoom makes the sheet wider than the screen.
      className={cn(
        'min-w-max compact:flex compact:flex-col',
        fit && 'mx-auto',
      )}
      style={{ zoom }}
    >
      {policy.looping && isLooping && practiceRange && (
        <div
          className={cn(
            'fixed top-35 ml-10 bg-bg rounded-md z-100 px-4 py-3 flex items-center gap-2',
            // Smaller, and in the corner whatever the height of the header.
            'compact:sticky compact:top-0 compact:left-0 compact:self-start compact:ml-0 compact:-mb-9 compact:h-9 compact:px-2 compact:py-0',
            // Opening the Grid loops its Measure, which the card would cover.
            // The Grid names that Measure, and closing it brings the card back.
            isEditing && revealIndex !== undefined && 'compact:hidden',
          )}
        >
          <div className="text-accent bg-accent-soft-bg p-2 border border-accent-soft-border rounded-md w-10 h-10 flex items-center justify-center compact:hidden">
            <FontAwesomeIcon icon={faRepeat} />
          </div>
          <div>
            <div className="text-[16px] font-semibold compact:hidden">
              Looping Section
            </div>
            <div className="text-xs text-text-muted">
              Measure{' '}
              {practiceRange.start === practiceRange.end
                ? practiceRange.start + 1
                : `${practiceRange.start + 1} - ${practiceRange.end + 1}`}
            </div>
          </div>
          <IconButton
            icon={faXmark}
            data-testid="clear-loop"
            onClick={() => onPracticeRangeChange?.(undefined)}
          />
        </div>
      )}
      <div
        className={cn(
          'flex flex-col items-center bg-paper rounded-[11px]',
          // A long name wraps instead of making the paper wider than the screen.
          fit ? 'text-center wrap-anywhere' : 'min-w-max',
        )}
        style={{
          padding: PAPER_MARGIN,
          zoom: fit?.scale,
          width: fit && fit.rowWidth + 2 * PAPER_MARGIN,
        }}
      >
        <h1 className="my-0 mx-auto text-4xl text-ink font-semibold">
          {songData.name}
        </h1>
        <div className="ml-auto text-[15px] italic font-bold flex flex-col items-end text-ink">
          <div>Music by {songData.artist}</div>
          <div>Arranged by {songData.charter}</div>
        </div>
        <div className="min-w-max relative z-0">
          <div
            ref={vexflowContainerRef}
            className="min-w-max pointer-events-none **:pointer-events-none"
          />
          {measureHighlights}
          <div
            ref={cursorRef}
            data-testid="playhead-cursor"
            className="absolute top-0 left-0 z-1 pointer-events-none shadow-accent-button will-change-transform"
            style={{ display: 'none' }}
          >
            <div
              className="absolute w-3 h-3 bg-accent-bright left-1/2 rounded-[3px]"
              style={{ transform: 'translateX(-50%) rotate(45deg)' }}
            />
            <div className="absolute w-0.75 bg-accent-bright h-full rounded-[3px] left-1/2 -translate-x-1/2" />
          </div>
        </div>
      </div>

      {enableColors && showReference && (
        // On small screens it wraps above the sheet music, instead of over it.
        <Reference
          className={cn(
            'fixed bottom-10 left-1/2 -translate-x-1/2',
            'compact:static compact:translate-x-0 compact:order-first compact:mb-2',
            // As wide as the sheet music, without making it any wider.
            'compact:w-0 compact:min-w-full compact:flex-wrap compact:justify-center',
          )}
        />
      )}
    </div>
  );
}
