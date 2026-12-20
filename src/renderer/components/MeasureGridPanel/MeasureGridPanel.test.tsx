import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeDrumPart } from '../../../chart-parser/test-support';
import { Note } from '../../../chart-parser/types';
import type { ClipboardPasteBlocker } from '../../hooks/useEditSession';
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
const panelOf = (
  notes: Note[],
  measureIndex = 0,
  numerator = 4,
  pasteBlocker?: ClipboardPasteBlocker,
) => (
  <MeasureGridPanel
    drumPart={makeDrumPart({
      timeSignatures: [
        { tick: 0, numerator, denominator: numerator === 6 ? 8 : 4 },
      ],
      notes,
    })}
    measureIndex={measureIndex}
    onMeasureChange={() => {}}
    onClose={() => {}}
    onAddNote={() => []}
    onRemoveNote={() => {}}
    onCycleArticulation={() => {}}
    onUndo={() => {}}
    onRedo={() => {}}
    canUndo={false}
    canRedo={false}
    onCopyMeasure={() => {}}
    onPasteMeasure={() => {}}
    pasteBlocker={pasteBlocker}
    onRevertMeasure={() => {}}
    onRevertDrumPart={() => {}}
    isMeasureEdited={false}
    isDrumPartEdited={false}
  />
);
const snareRow = () =>
  within(
    screen
      .getAllByTestId('grid-row')
      .find((row) => row.getAttribute('data-drum') === 'snare')!,
  );

function renderPanel(notes: Note[]) {
  render(panelOf(notes));

  return snareRow();
}

const subdivisionPickers = () =>
  screen.getAllByRole<HTMLSelectElement>('combobox', { name: /Subdivision/ });
const optionsOf = (picker: HTMLSelectElement) =>
  Array.from(picker.options).map((option) => option.value);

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

  describe('Subdivisions', () => {
    it('offers each Beat the Subdivisions valid for it', () => {
      const { unmount } = render(panelOf([note(0)]));

      expect(subdivisionPickers().map(optionsOf)).toEqual(
        Array(4).fill(['4', '3', '6', '8']),
      );
      unmount();

      render(panelOf([note(0)], 0, 6));
      expect(subdivisionPickers().map(optionsOf)).toEqual(
        Array(2).fill(['6', '12']),
      );
    });

    it('splits a Beat into the chosen Subdivision, leaving its Notes where they are', () => {
      const snare = renderPanel([note(0), note(120)]);

      expect(subdivisionPickers()[0]).toHaveValue('4');
      fireEvent.change(subdivisionPickers()[0], { target: { value: '3' } });

      expect(subdivisionPickers()[0]).toHaveValue('3');
      expect(snare.getAllByTestId('grid-step')).toHaveLength(3 + 4 + 4 + 4);
      expect(snare.getAllByTestId('grid-note')).toHaveLength(2);
      // 120 ticks is a 16th, on no Step of 8th-note triplets.
      expect(snare.getAllByTestId('grid-off-grid-note')).toHaveLength(1);
    });

    it("keeps each Beat's Subdivision while the Notes change, until another Measure opens", () => {
      // 160 ticks is an 8th-note triplet, so the first Beat opens in 3 Steps.
      const nextMeasure = note(1920);
      const { rerender } = render(panelOf([note(160), nextMeasure]));

      fireEvent.change(subdivisionPickers()[1], { target: { value: '8' } });
      rerender(panelOf([nextMeasure]));

      expect(subdivisionPickers().map((picker) => picker.value)).toEqual([
        '3',
        '8',
        '4',
        '4',
      ]);

      rerender(panelOf([nextMeasure], 1));
      rerender(panelOf([note(160), nextMeasure], 0));

      expect(subdivisionPickers().map((picker) => picker.value)).toEqual([
        '3',
        '4',
        '4',
        '4',
      ]);
    });
  });

  it.each([
    ['nothing-copied', 'Copy a Measure first'],
    ['time-signature', 'The copied Measure has a different time signature'],
    ['missing-drum', "The copied Measure has a Drum this Kit doesn't have"],
    ['outside-measure', 'A copied Note would fall outside this Measure'],
  ] as const)('tells why a paste is blocked: %s', (block, reason) => {
    render(panelOf([note(0)], 0, 4, block));

    const paste = screen.getByTestId('grid-paste-measure');

    expect(paste).toBeDisabled();
    expect(paste).toHaveAttribute('title', reason);
  });
});
