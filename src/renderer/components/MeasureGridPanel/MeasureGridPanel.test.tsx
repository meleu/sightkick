import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeDrumPart } from '../../../chart-parser/test-support';
import { Note } from '../../../chart-parser/types';
import { MeasureGridPanel } from './MeasureGridPanel';

const note = (tick: number, marks: Partial<Note> = {}): Note => ({
  tick,
  drum: 'snare',
  accent: false,
  ghost: false,
  doubleKick: false,
  flam: false,
  ...marks,
});

function renderPanel(notes: Note[]) {
  render(
    <MeasureGridPanel
      drumPart={makeDrumPart({
        timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
        notes,
      })}
      measureIndex={0}
      onMeasureChange={() => {}}
      onClose={() => {}}
      onAddNote={() => []}
      onRemoveNote={() => {}}
    />,
  );

  const snare = screen
    .getAllByTestId('grid-row')
    .find((row) => row.getAttribute('data-drum') === 'snare')!;

  return within(snare);
}

describe('MeasureGridPanel', () => {
  it('draws an Off-grid Note at its true position in its Beat', () => {
    // 150 ticks into the second Beat of 480 is on no Step of any Subdivision.
    // In 16ths it is a quarter of the way from Step 1 to Step 2, and each
    // Step's Note is drawn in the middle of its quarter of the Beat.
    const snare = renderPanel([note(0), note(480 + 150)]);
    const [offGrid] = snare.getAllByTestId('grid-off-grid-note');

    expect(offGrid.style.left).toBe('43.75%');
    expect(snare.getAllByTestId('grid-note')).toHaveLength(2);
  });

  it('draws a Flam as one Note on one Step', () => {
    const snare = renderPanel([note(120, { flam: true })]);
    const notes = snare.getAllByTestId('grid-note');

    expect(notes).toHaveLength(1);
    expect(notes[0]).toHaveAttribute('data-flam', 'true');
    expect(snare.getAllByTestId('grid-step')[1]).toContainElement(notes[0]);
    expect(snare.queryByTestId('grid-off-grid-note')).toBeNull();
  });
});
