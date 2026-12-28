import {
  type ComponentProps,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  faChevronLeft,
  faChevronRight,
  faCopy,
  faPaste,
  faRotateLeft,
  faRotateRight,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { Button } from 'antd';
import { DrumPart } from '../../../chart-parser/drum-part';
import { GridNote, measureGrid } from '../../../chart-parser/grid';
import { Drum } from '../../../chart-parser/kit';
import { Note } from '../../../chart-parser/types';
import { cn } from '../../cn';
import type { ClipboardPasteBlocker } from '../../hooks/useEditSession';
import {
  preventLongPressMenu,
  type SecondaryPress,
  useSecondaryPress,
} from '../../hooks/useSecondaryPress';
import { KIT_ELEMENTS } from '../../constants';
import {
  articulationOf,
  type Articulation,
  type FlamConversionBlocker,
} from '../../services/edit-session';
import { IconButton } from '../IconButton';
import { ArticulationMenu } from './ArticulationMenu';

interface Props {
  drumPart: DrumPart;
  measureIndex: number;
  onMeasureChange(index: number): void;
  onClose(): void;
  /** Adds a Note on a Step, returning the Notes of the same Lane it replaced. */
  onAddNote(tick: number, drum: Drum): readonly Note[];
  onRemoveNote(note: Note): void;
  /**
   * Writes an Articulation on the Note for `drum` at `tick`, adding it on an
   * empty Cell, and returns the Notes of the same Lane it replaced.
   */
  onWriteArticulation(
    tick: number,
    drum: Drum,
    articulation: Articulation,
  ): readonly Note[];
  /** Switches a kick Note between the two pedals. */
  onToggleDoubleKick(note: Note): void;
  /** Undoes the last change to the Notes of this difficulty. */
  onUndo(): void;
  /** Redoes the last undone change to the Notes of this difficulty. */
  onRedo(): void;
  canUndo: boolean;
  canRedo: boolean;
  /** Copies this Measure, as currently edited. */
  onCopyMeasure(): void;
  /** Pastes the copied Measure in place of every Note in this one. */
  onPasteMeasure(): void;
  /** Why the copied Measure can't be pasted here, or undefined when it can. */
  pasteBlocker: ClipboardPasteBlocker | undefined;
  /** Puts the Original Drum part's Notes back in this Measure. */
  onRevertMeasure(): void;
  /** Asks to put the whole Original Drum part back. */
  onRevertDrumPart(): void;
  /** Asks to turn every tom 1 + snare pair of the Drum part into a Flam. */
  onConvertPairsToFlams(): void;
  /** Why the pairs can't be converted, or undefined when they can. */
  flamConversionBlocker: FlamConversionBlocker | undefined;
  /** Whether this Measure's Notes differ from the Original Drum part's. */
  isMeasureEdited: boolean;
  /** Whether any Measure of this difficulty is edited. */
  isDrumPartEdited: boolean;
}

/** What the paste button says when a paste is blocked. */
const PASTE_BLOCKER_REASONS: Record<ClipboardPasteBlocker, string> = {
  'nothing-copied': 'Copy a Measure first',
  'time-signature': 'The copied Measure has a different time signature',
  'missing-drum': "The copied Measure has a Drum this Kit doesn't have",
  'outside-measure': 'A copied Note would fall outside this Measure',
};
/** What the button converting tom 1 + snare says when it is blocked. */
const FLAM_CONVERSION_BLOCKER_REASONS: Record<FlamConversionBlocker, string> = {
  'no-tom1': 'This Chart has no tom 1',
  'ambiguous-tom1': "This Chart doesn't tell tom 1 from hihat",
  'no-pairs': 'No tom 1 + snare to convert',
};
/**
 * Each mark of an Articulation, in the order a Note's Cell shows them: a Flam
 * from a Chart can be accented or ghosted too, written `f>` or `fg`.
 */
const ARTICULATION_MARKS = [
  { isMarked: (note: GridNote) => note.flam, mark: 'f', name: 'Flam' },
  { isMarked: (note: GridNote) => note.accent, mark: '>', name: 'Accent' },
  { isMarked: (note: GridNote) => note.ghost, mark: 'g', name: 'Ghost' },
];

/** The characters a Note's Cell shows for its Articulation, none if normal. */
function articulationMark(note: GridNote): string {
  return ARTICULATION_MARKS.filter(({ isMarked }) => isMarked(note))
    .map(({ mark }) => mark)
    .join('');
}

/**
 * A Note's tooltip: its Articulation, then whether it's a double kick, which
 * is not an Articulation. A normal Note has none.
 */
function noteTooltip(note: GridNote): string | undefined {
  const names = ARTICULATION_MARKS.filter(({ isMarked }) => isMarked(note)).map(
    ({ name }) => name,
  );

  if (note.doubleKick) {
    names.push('Double kick');
  }

  return names.length > 0 ? names.join(', ') : undefined;
}

/**
 * A Note in its Cell: its Articulation, and a `2` when it's a double kick. A
 * bare mark shows none of it, for an Off-grid Note's dot too small to hold them.
 */
function NoteMark({ note, bare = false }: { note: GridNote; bare?: boolean }) {
  return (
    <span
      data-testid="grid-note"
      data-accent={note.accent || undefined}
      data-ghost={note.ghost || undefined}
      data-flam={note.flam || undefined}
      data-double-kick={note.doubleKick || undefined}
      title={bare ? undefined : noteTooltip(note)}
      className="text-xs font-bold leading-none text-bg"
    >
      {!bare && articulationMark(note)}
      {!bare && note.doubleKick && (
        <span className="absolute top-0.5 right-1 text-[9px]">2</span>
      )}
    </span>
  );
}

/** A Cell or Off-grid Note, which can be right-clicked or long-pressed too. */
function PressableButton({
  onSecondaryPress,
  ...props
}: ComponentProps<'button'> & {
  onSecondaryPress(press: SecondaryPress): void;
}) {
  return (
    <button type="button" {...props} {...useSecondaryPress(onSecondaryPress)} />
  );
}

/**
 * Where an Off-grid Note is drawn across its Beat, from 0 to 1. A Note on a
 * Step is drawn in the middle of that Step's share of the Beat, so an Off-grid
 * Note is shifted by half a Step to line up with them.
 */
function drawnAt({ position }: GridNote, subdivision: number): number {
  return Math.min(1, Math.max(0, position + 0.5 / subdivision));
}

function defaultSubdivisions(drumPart: DrumPart, measureIndex: number) {
  return measureGrid(drumPart, measureIndex).beats.map(
    (beat) => beat.subdivision,
  );
}

/**
 * A Measure of the Drum part as a Grid: one row per Drum in its Kit and one
 * column per Step. Off-grid Notes are drawn at their true position in their
 * Beat. Clicking an empty Step adds a Note and clicking a Note removes it.
 * Right-clicking a Cell or Off-grid Note, or long-pressing it with a finger,
 * opens a menu to pick its one Articulation, except on kick, where it switches
 * a Note to the other pedal. A Step whose Note a new Note of the same Lane replaced is briefly marked.
 *
 * Each Beat's Subdivision can be changed. A Measure opens with each Beat's
 * default Subdivision and keeps it while its Notes change, so a Beat never
 * shifts under the drummer. Changing a Subdivision only redraws the Grid and
 * leaves the Drum part alone. See GLOSSARY.md.
 */
export function MeasureGridPanel({
  drumPart,
  measureIndex,
  onMeasureChange,
  onClose,
  onAddNote,
  onRemoveNote,
  onWriteArticulation,
  onToggleDoubleKick,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onCopyMeasure,
  onPasteMeasure,
  pasteBlocker,
  onRevertMeasure,
  onRevertDrumPart,
  onConvertPairsToFlams,
  flamConversionBlocker,
  isMeasureEdited,
  isDrumPartEdited,
}: Props) {
  // The Subdivisions belong to their Measure, so opening another Measure
  // starts again from its defaults.
  const [chosen, setChosen] = useState(() => ({
    measureIndex,
    subdivisions: defaultSubdivisions(drumPart, measureIndex),
  }));
  let { subdivisions } = chosen;

  if (chosen.measureIndex !== measureIndex) {
    subdivisions = defaultSubdivisions(drumPart, measureIndex);
    setChosen({ measureIndex, subdivisions });
  }

  const grid = useMemo(
    () => measureGrid(drumPart, measureIndex, subdivisions),
    [drumPart, measureIndex, subdivisions],
  );
  const changeSubdivision = (beat: number, subdivision: number) =>
    setChosen({
      measureIndex,
      subdivisions: subdivisions.map((current, index) =>
        index === beat ? subdivision : current,
      ),
    });
  const notesOf = (drum: Drum, beat: number) =>
    grid.notes.filter((note) => note.drum === drum && note.beat === beat);
  // Each replacement gets its own id, so a second one restarts the cue. The
  // cue belongs to its Measure, so moving to another Measure drops it, and it
  // ends with its animation.
  const [cue, setCue] = useState<{
    id: number;
    measureIndex: number;
    notes: readonly Note[];
  }>({ id: 0, measureIndex, notes: [] });
  const wasReplaced = (drum: Drum, tick: number) =>
    cue.measureIndex === measureIndex &&
    cue.notes.some((note) => note.drum === drum && note.tick === tick);
  const cueReplaced = (notes: readonly Note[]) => {
    if (notes.length > 0) {
      setCue(({ id }) => ({ id: id + 1, measureIndex, notes }));
    }
  };
  const addNote = (tick: number, drum: Drum) =>
    cueReplaced(onAddNote(tick, drum));
  // The Articulation menu belongs to its Measure, so opening another one
  // closes it.
  const [menu, setMenu] = useState<{
    measureIndex: number;
    tick: number;
    drum: Drum;
    current: Articulation | undefined;
    x: number;
    y: number;
  }>();
  /** The Cell or Off-grid Note the menu opened from, given focus back as it closes. */
  const menuOpener = useRef<HTMLElement>(null);

  if (menu && menu.measureIndex !== measureIndex) {
    setMenu(undefined);
  }

  /**
   * On right-click or long press, a kick Note switches its pedal and an empty
   * kick Cell does nothing. Any other Cell or Off-grid Note opens the
   * Articulation menu.
   */
  const handleSecondaryPress = (
    { pressed, x, y }: SecondaryPress,
    tick: number,
    drum: Drum,
    note: Note | undefined,
  ) => {
    if (drum === 'kick') {
      if (note) {
        onToggleDoubleKick(note);
      }

      return;
    }

    setMenu({
      measureIndex,
      tick,
      drum,
      current: note && articulationOf(note),
      x,
      y,
    });
    menuOpener.current = pressed;
  };
  const closeMenu = useCallback((returnFocus: boolean) => {
    if (returnFocus) {
      menuOpener.current?.focus();
    }

    setMenu(undefined);
  }, []);
  const pickArticulation = (articulation: Articulation) => {
    if (!menu) {
      return;
    }

    closeMenu(true);
    cueReplaced(onWriteArticulation(menu.tick, menu.drum, articulation));
  };

  return (
    <aside
      data-testid="measure-grid-panel"
      // The scroll padding is the height of the toolbar, of one row or two, so
      // that nothing scrolled to ends up under it.
      className="compact:scroll-pt-9 max-sm:scroll-pt-18 max-h-[50%] shrink-0 overflow-auto border-t border-border bg-surface p-4 compact:p-2 compact:pt-0"
    >
      <div className="mx-auto max-w-[1200px] flex flex-col gap-4 compact:gap-1">
        <div
          // Stays in reach while the Drums scroll under it.
          className="flex items-center gap-2 compact:sticky compact:-top-px compact:z-10 compact:bg-surface compact:py-1 max-sm:flex-wrap"
        >
          <IconButton
            icon={faChevronLeft}
            data-testid="grid-previous-measure"
            aria-label="Previous Measure"
            disabled={measureIndex === 0}
            onClick={() => onMeasureChange(measureIndex - 1)}
          />
          <div className="text-[16px] font-semibold">
            Measure {measureIndex + 1}
          </div>
          <IconButton
            icon={faChevronRight}
            data-testid="grid-next-measure"
            aria-label="Next Measure"
            disabled={measureIndex === drumPart.measures.length - 1}
            onClick={() => onMeasureChange(measureIndex + 1)}
          />
          <IconButton
            icon={faCopy}
            data-testid="grid-copy-measure"
            aria-label="Copy Measure"
            title="Copy Measure"
            onClick={onCopyMeasure}
          />
          <IconButton
            icon={faPaste}
            data-testid="grid-paste-measure"
            aria-label="Paste Measure"
            title={
              pasteBlocker
                ? PASTE_BLOCKER_REASONS[pasteBlocker]
                : 'Paste Measure'
            }
            disabled={pasteBlocker !== undefined}
            onClick={onPasteMeasure}
          />
          <IconButton
            icon={faRotateLeft}
            data-testid="grid-undo"
            aria-label="Undo"
            title="Undo"
            disabled={!canUndo}
            onClick={onUndo}
          />
          <IconButton
            icon={faRotateRight}
            data-testid="grid-redo"
            aria-label="Redo"
            title="Redo"
            disabled={!canRedo}
            onClick={onRedo}
          />
          <Button
            size="small"
            className="ml-auto"
            data-testid="grid-convert-to-flams"
            aria-label="Tom 1 + snare to Flam"
            title={
              flamConversionBlocker &&
              FLAM_CONVERSION_BLOCKER_REASONS[flamConversionBlocker]
            }
            disabled={flamConversionBlocker !== undefined}
            onClick={onConvertPairsToFlams}
          >
            {/* The whole label would push the toolbar off a small screen. */}
            <span className="max-md:hidden">Tom 1 + snare to Flam</span>
            <span className="md:hidden">Flams</span>
          </Button>
          <Button
            size="small"
            className="max-sm:ml-auto"
            data-testid="grid-revert-measure"
            disabled={!isMeasureEdited}
            onClick={onRevertMeasure}
          >
            Revert Measure
          </Button>
          <Button
            size="small"
            danger
            data-testid="grid-revert-drum-part"
            disabled={!isDrumPartEdited}
            onClick={onRevertDrumPart}
          >
            Revert Drum part
          </Button>
          <IconButton
            icon={faXmark}
            data-testid="grid-close"
            aria-label="Close"
            onClick={onClose}
          />
        </div>

        <div
          className="flex flex-col gap-1"
          onContextMenu={preventLongPressMenu}
        >
          <div className="flex items-center gap-2">
            <div className="w-14 shrink-0 text-xs text-text-muted">Steps</div>
            {grid.beats.map((beat, beatIndex) => (
              <div key={beat.startTick} className="flex grow basis-0">
                <select
                  aria-label={`Beat ${beatIndex + 1} Subdivision`}
                  className="w-full rounded-sm border border-border bg-fill px-1 text-xs cursor-pointer"
                  value={beat.subdivision}
                  onChange={(event) =>
                    changeSubdivision(beatIndex, Number(event.target.value))
                  }
                >
                  {beat.subdivisions.map((subdivision) => (
                    <option
                      key={subdivision}
                      value={subdivision}
                      className="bg-surface-raised text-text"
                    >
                      {subdivision}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          {grid.drums.map((drum) => {
            const display = KIT_ELEMENTS.get(drum);
            const drumName = display?.displayName ?? drum;

            return (
              <div
                key={drum}
                data-testid="grid-row"
                data-drum={drum}
                className="flex items-center gap-2"
              >
                <div className="w-14 shrink-0 text-xs text-text-muted">
                  {drumName}
                </div>
                {grid.beats.map((beat, beatIndex) => {
                  const notes = notesOf(drum, beatIndex);

                  return (
                    <div
                      key={beat.startTick}
                      className="@container relative flex grow basis-0 gap-px"
                    >
                      {beat.stepTicks.map((tick, step) => {
                        const note = notes.find((n) => n.step === step);
                        const isReplaced = !note && wasReplaced(drum, tick);

                        return (
                          <PressableButton
                            key={isReplaced ? `${tick}-${cue.id}` : tick}
                            data-testid="grid-step"
                            data-note={note ? true : undefined}
                            data-replaced={isReplaced || undefined}
                            aria-label={`${
                              note ? 'Remove' : 'Add'
                            } ${drumName}`}
                            className={cn(
                              'relative h-6 pointer-coarse:h-11 grow basis-0 flex items-center justify-center rounded-sm cursor-pointer hover:brightness-125',
                              step === 0 ? 'bg-fill-strong' : 'bg-fill',
                              isReplaced &&
                                'animate-[sk-grid-replaced_600ms_ease-out]',
                            )}
                            style={
                              note
                                ? { background: display?.color }
                                : isReplaced
                                ? { color: display?.color }
                                : undefined
                            }
                            onAnimationEnd={() =>
                              setCue((current) => ({ ...current, notes: [] }))
                            }
                            onClick={() => {
                              if (note) {
                                onRemoveNote(note);
                              } else {
                                addNote(tick, drum);
                              }
                            }}
                            onSecondaryPress={(press) =>
                              handleSecondaryPress(press, tick, drum, note)
                            }
                          >
                            {note && <NoteMark note={note} />}
                          </PressableButton>
                        );
                      })}
                      {notes
                        .filter((note) => note.step === undefined)
                        .map((note) => (
                          <PressableButton
                            key={`${note.tick}-${note.doubleKick}`}
                            data-testid="grid-off-grid-note"
                            aria-label={`Remove Off-grid ${drumName}`}
                            title={noteTooltip(note)}
                            className="absolute top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-70 cursor-pointer hover:opacity-100 pointer-coarse:w-4 pointer-coarse:h-4 pointer-coarse:before:absolute pointer-coarse:before:-inset-y-3.5 pointer-coarse:before:left-1/2 pointer-coarse:before:-translate-x-1/2 pointer-coarse:before:w-[clamp(100%,100cqw/var(--subdivision),28px)]"
                            // On touch screens it can be pressed beside its dot
                            // too, up to a Cell's width, so that the Cells
                            // around it can always be reached.
                            style={{
                              ['--subdivision' as string]: beat.subdivision,
                              left: `${drawnAt(note, beat.subdivision) * 100}%`,
                              background: display?.color,
                            }}
                            onClick={() => onRemoveNote(note)}
                            onSecondaryPress={(press) =>
                              handleSecondaryPress(press, note.tick, drum, note)
                            }
                          >
                            <NoteMark note={note} bare />
                          </PressableButton>
                        ))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {menu && (
        <ArticulationMenu
          key={`${menu.tick}-${menu.drum}`}
          x={menu.x}
          y={menu.y}
          openerRef={menuOpener}
          current={menu.current}
          onPick={pickArticulation}
          onClose={closeMenu}
        />
      )}
    </aside>
  );
}
