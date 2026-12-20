import { useMemo } from 'react';
import {
  faChevronLeft,
  faChevronRight,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { DrumPart } from '../../../chart-parser/drum-part';
import { GridNote, measureGrid } from '../../../chart-parser/grid';
import { Drum } from '../../../chart-parser/kit';
import { cn } from '../../cn';
import { KIT_ELEMENTS } from '../../constants';
import { IconButton } from '../IconButton';

interface Props {
  drumPart: DrumPart;
  measureIndex: number;
  onMeasureChange(index: number): void;
  onClose(): void;
}

/** A Note, with a smaller grace stroke before it when it is a Flam. */
function NoteMark({ note, color }: { note: GridNote; color?: string }) {
  return (
    <span
      data-testid="grid-note"
      data-flam={note.flam || undefined}
      title={note.flam ? 'Flam' : undefined}
      className="flex items-center"
    >
      {note.flam && (
        <span
          className="block w-1.5 h-1.5 -mr-0.5 rounded-full"
          style={{ background: color }}
        />
      )}
      <span
        className={cn(
          'block w-3 h-3 rounded-full',
          note.ghost && 'opacity-50',
          note.accent && 'ring-2 ring-text',
        )}
        style={{ background: color }}
      />
    </span>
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

/**
 * A Measure of the Drum part as a read-only Grid: one row per Drum in its Kit
 * and one column per Step. Off-grid Notes are drawn at their true position in
 * their Beat. See GLOSSARY.md.
 */
export function MeasureGridPanel({
  drumPart,
  measureIndex,
  onMeasureChange,
  onClose,
}: Props) {
  const grid = useMemo(
    () => measureGrid(drumPart, measureIndex),
    [drumPart, measureIndex],
  );
  const notesOf = (drum: Drum, beat: number) =>
    grid.notes.filter((note) => note.drum === drum && note.beat === beat);

  return (
    <aside
      data-testid="measure-grid-panel"
      className="w-[min(640px,45%)] shrink-0 overflow-auto border-l border-border bg-surface p-4 flex flex-col gap-4"
    >
      <div className="flex items-center gap-2">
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
          icon={faXmark}
          data-testid="grid-close"
          aria-label="Close"
          className="ml-auto"
          onClick={onClose}
        />
      </div>

      <div className="flex flex-col gap-1">
        {grid.drums.map((drum) => {
          const display = KIT_ELEMENTS.get(drum);

          return (
            <div
              key={drum}
              data-testid="grid-row"
              data-drum={drum}
              className="flex items-center gap-2"
            >
              <div className="w-14 shrink-0 text-xs text-text-muted">
                {display?.displayName ?? drum}
              </div>
              {grid.beats.map((beat, beatIndex) => {
                const notes = notesOf(drum, beatIndex);

                return (
                  <div
                    key={beat.startTick}
                    className="relative flex grow basis-0 gap-px"
                  >
                    {beat.stepTicks.map((tick, step) => {
                      const note = notes.find((n) => n.step === step);

                      return (
                        <div
                          key={tick}
                          data-testid="grid-step"
                          data-note={note ? true : undefined}
                          className={cn(
                            'h-6 grow basis-0 flex items-center justify-center rounded-sm',
                            step === 0 ? 'bg-fill-strong' : 'bg-fill',
                          )}
                        >
                          {note && (
                            <NoteMark note={note} color={display?.color} />
                          )}
                        </div>
                      );
                    })}
                    {notes
                      .filter((note) => note.step === undefined)
                      .map((note) => (
                        <div
                          key={`${note.tick}-${note.doubleKick}`}
                          data-testid="grid-off-grid-note"
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-70"
                          style={{
                            left: `${drawnAt(note, beat.subdivision) * 100}%`,
                          }}
                        >
                          <NoteMark note={note} color={display?.color} />
                        </div>
                      ))}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
