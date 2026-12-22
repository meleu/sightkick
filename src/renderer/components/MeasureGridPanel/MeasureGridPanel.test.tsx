import { ComponentProps } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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
  handlers: Partial<ComponentProps<typeof MeasureGridPanel>> = {},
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
    onWriteArticulation={() => []}
    onToggleDoubleKick={() => {}}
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
    {...handlers}
  />
);
const rowOf = (drum: Note['drum']) =>
  within(
    screen
      .getAllByTestId('grid-row')
      .find((row) => row.getAttribute('data-drum') === drum)!,
  );
const snareRow = () => rowOf('snare');

function renderPanel(notes: Note[]) {
  render(panelOf(notes));

  return snareRow();
}

const articulationMenu = () =>
  screen.getByRole('menu', { name: 'Articulation' });
const checkedArticulation = () =>
  within(articulationMenu())
    .getAllByRole('menuitemradio')
    .filter((item) => item.getAttribute('aria-checked') === 'true')
    .map((item) => item.textContent);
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

  it("draws an Off-grid Note as a bar of its Drum's colour, naming its Articulation only in its tooltip", () => {
    const snare = renderPanel([note(150, { accent: true })]);
    const offGrid = snare.getByTestId('grid-off-grid-note');

    expect(offGrid.textContent).toBe('');
    expect(offGrid).toHaveAttribute('title', 'Accent');
    expect(offGrid.style.background).toBe('var(--color-red)');
  });

  it.each([
    ['an accented Flam', { flam: true, accent: true }, 'Flam, Accent'],
    ['a ghosted Flam', { flam: true, ghost: true }, 'Flam, Ghost'],
    [
      'an accented double kick',
      { drum: 'kick' as const, doubleKick: true, accent: true },
      'Accent, Double kick',
    ],
  ])('names everything about %s in its Off-grid tooltip', (_, marks, name) => {
    render(panelOf([note(150, marks)]));

    expect(screen.getByTestId('grid-off-grid-note')).toHaveAttribute(
      'title',
      name,
    );
  });

  it('draws a Flam as one Note on one Step', () => {
    const snare = renderPanel([note(120, { flam: true })]);
    const notes = snare.getAllByTestId('grid-note');

    expect(notes).toHaveLength(1);
    expect(notes[0]).toHaveAttribute('data-flam', 'true');
    expect(snare.getAllByTestId('grid-step')[1]).toContainElement(notes[0]);
    expect(snare.queryByTestId('grid-off-grid-note')).toBeNull();
  });

  describe("a Note's Cell", () => {
    it.each([
      ['normal', {}, ''],
      ['accented', { accent: true }, '>'],
      ['ghosted', { ghost: true }, 'g'],
      ['Flam', { flam: true }, 'f'],
      ['accented Flam', { flam: true, accent: true }, 'f>'],
      ['ghosted Flam', { flam: true, ghost: true }, 'fg'],
    ])('marks a %s Note with its Articulation', (_, marks, mark) => {
      const snare = renderPanel([note(0, marks)]);

      expect(snare.getAllByTestId('grid-step')[0].textContent).toBe(mark);
    });

    it.each([
      ['double kick', {}, '2'],
      ['accented double kick', { accent: true }, '>2'],
    ])('marks a %s with a 2 after its Articulation', (_, marks, mark) => {
      render(panelOf([note(0, { drum: 'kick', doubleKick: true, ...marks })]));

      expect(rowOf('kick').getAllByTestId('grid-step')[0].textContent).toBe(
        mark,
      );
    });

    it("is filled with its Drum's colour, and an empty Cell is not", () => {
      const [withNote, empty] = renderPanel([note(0)]).getAllByTestId(
        'grid-step',
      );

      expect(withNote.style.background).toBe('var(--color-red)');
      expect(empty.style.background).toBe('');
    });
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

  describe('the Articulation menu', () => {
    it("lists every Articulation when a Note is right-clicked, the Note's own checked", () => {
      const snare = renderPanel([note(0, { ghost: true })]);

      fireEvent.contextMenu(snare.getAllByTestId('grid-step')[0]);

      expect(
        within(articulationMenu())
          .getAllByRole('menuitemradio')
          .map((item) => item.textContent),
      ).toEqual(['Normal', 'Accent', 'Ghost', 'Flam']);
      expect(checkedArticulation()).toEqual(['Ghost']);
    });

    it('writes the picked Articulation on an empty Cell and closes', () => {
      const onWriteArticulation = vi.fn(() => []);

      render(panelOf([note(0)], 0, 4, undefined, { onWriteArticulation }));
      fireEvent.contextMenu(snareRow().getAllByTestId('grid-step')[2]);

      expect(checkedArticulation()).toEqual([]);
      fireEvent.click(
        within(articulationMenu()).getByRole('menuitemradio', {
          name: 'Accent',
        }),
      );

      expect(onWriteArticulation).toHaveBeenCalledWith(240, 'snare', 'accent');
      expect(screen.queryByRole('menu')).toBeNull();
    });

    it.each([
      [
        'Escape is pressed',
        () => fireEvent.keyDown(articulationMenu(), { key: 'Escape' }),
      ],
      [
        'the drummer clicks outside it',
        () => {
          fireEvent.pointerDown(document.body);
          fireEvent.pointerUp(document.body);
          fireEvent.click(document.body);
        },
      ],
    ])('closes without writing anything when %s', (_, close) => {
      const onWriteArticulation = vi.fn(() => []);

      render(panelOf([note(0)], 0, 4, undefined, { onWriteArticulation }));
      fireEvent.contextMenu(snareRow().getAllByTestId('grid-step')[0]);
      close();

      expect(screen.queryByRole('menu')).toBeNull();
      expect(onWriteArticulation).not.toHaveBeenCalled();
    });

    it('moves to another Cell when that one is right-clicked', () => {
      const onWriteArticulation = vi.fn(() => []);

      render(
        panelOf([note(0, { accent: true })], 0, 4, undefined, {
          onWriteArticulation,
        }),
      );
      fireEvent.contextMenu(snareRow().getAllByTestId('grid-step')[0]);
      fireEvent.contextMenu(snareRow().getAllByTestId('grid-step')[1]);

      expect(screen.getAllByRole('menu')).toHaveLength(1);
      expect(checkedArticulation()).toEqual([]);
      fireEvent.click(
        within(articulationMenu()).getByRole('menuitemradio', { name: 'Flam' }),
      );
      expect(onWriteArticulation).toHaveBeenCalledWith(120, 'snare', 'flam');
    });

    it('picks with the arrow keys and Enter, starting from the checked Articulation', () => {
      const onWriteArticulation = vi.fn(() => []);

      render(
        panelOf([note(0, { ghost: true })], 0, 4, undefined, {
          onWriteArticulation,
        }),
      );
      fireEvent.contextMenu(snareRow().getAllByTestId('grid-step')[0]);

      const item = (name: string) =>
        within(articulationMenu()).getByRole('menuitemradio', { name });

      expect(item('Ghost')).toHaveFocus();
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
      expect(item('Flam')).toHaveFocus();
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
      expect(item('Normal')).toHaveFocus();
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
      expect(item('Ghost')).toHaveFocus();
      fireEvent.keyDown(document.activeElement!, { key: 'Enter' });

      expect(onWriteArticulation).toHaveBeenCalledWith(0, 'snare', 'ghost');
    });

    it('opens no menu on kick, where right-clicking a Note switches its pedal', () => {
      const onToggleDoubleKick = vi.fn();
      const kick = note(0, { drum: 'kick' });

      render(panelOf([kick], 0, 4, undefined, { onToggleDoubleKick }));

      const [onNote, empty] = rowOf('kick').getAllByTestId('grid-step');

      fireEvent.contextMenu(empty);
      expect(onToggleDoubleKick).not.toHaveBeenCalled();
      fireEvent.contextMenu(onNote);

      expect(onToggleDoubleKick).toHaveBeenCalledWith(
        expect.objectContaining({ tick: 0, drum: 'kick' }),
      );
      expect(screen.queryByRole('menu')).toBeNull();
    });

    it('closes without adding a Note when another Cell is clicked', () => {
      const onAddNote = vi.fn(() => []);

      render(panelOf([note(0)], 0, 4, undefined, { onAddNote }));
      fireEvent.contextMenu(snareRow().getAllByTestId('grid-step')[0]);

      const other = snareRow().getAllByTestId('grid-step')[3];

      fireEvent.pointerDown(other);
      fireEvent.pointerUp(other);
      fireEvent.click(other);

      expect(screen.queryByRole('menu')).toBeNull();
      expect(onAddNote).not.toHaveBeenCalled();
      fireEvent.pointerDown(other);
      fireEvent.pointerUp(other);
      fireEvent.click(other);
      expect(onAddNote).toHaveBeenCalledOnce();
    });

    it('gives focus back to the Cell it opened from', () => {
      render(panelOf([note(0)]));

      const cell = snareRow().getAllByTestId('grid-step')[0];

      fireEvent.contextMenu(cell);
      fireEvent.keyDown(articulationMenu(), { key: 'Escape' });
      expect(cell).toHaveFocus();

      fireEvent.contextMenu(cell);
      fireEvent.click(
        within(articulationMenu()).getByRole('menuitemradio', {
          name: 'Accent',
        }),
      );
      expect(cell).toHaveFocus();
    });

    it('closes when focus leaves it or the page scrolls', () => {
      render(panelOf([note(0)]));

      const cell = snareRow().getAllByTestId('grid-step')[0];

      fireEvent.contextMenu(cell);
      fireEvent.blur(screen.getAllByRole('menuitemradio')[0], {
        relatedTarget: cell,
      });
      expect(screen.queryByRole('menu')).toBeNull();

      fireEvent.contextMenu(cell);
      fireEvent.scroll(window);
      expect(screen.queryByRole('menu')).toBeNull();
    });

    it('stays closed after another Measure opens and this one opens again', () => {
      const nextMeasure = note(1920);
      const { rerender } = render(panelOf([note(0), nextMeasure]));

      fireEvent.contextMenu(snareRow().getAllByTestId('grid-step')[0]);
      rerender(panelOf([note(0), nextMeasure], 1));
      rerender(panelOf([note(0), nextMeasure], 0));

      expect(screen.queryByRole('menu')).toBeNull();
    });
  });
});
