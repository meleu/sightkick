import { describe, expect, it } from 'vitest';
import { countsFor } from './counts';
import { makeDrumPart } from './test-support';
import { Note } from './types';

const QUARTER = 480;

function snare(tick: number, overrides: Partial<Note> = {}): Note {
  return {
    tick,
    drum: 'snare',
    accent: false,
    ghost: false,
    doubleKick: false,
    flam: false,
    ...overrides,
  };
}

/**
 * The Counts of a Measure with these Notes, left to right. Silent numbers are
 * in parentheses.
 */
function countsOf(notes: Note[], [numerator, denominator] = [4, 4]) {
  const [measure] = makeDrumPart({
    timeSignatures: [{ tick: 0, numerator, denominator }],
    // A Drum part ends with its last Note, so one after the Measure keeps it.
    notes: [...notes, snare((numerator * 4 * QUARTER) / denominator)],
  }).measures;

  return countsFor(measure)
    .map(({ text, silent }) => (silent ? `(${text})` : text))
    .join(' ');
}

/** Notes evenly spaced from the start of the Measure. */
function every(step: number, length: number) {
  return Array.from({ length }, (_, i) => snare(Math.round(i * step)));
}

/** Notes at these positions of the first quarter note. */
function at(...positions: number[]) {
  return positions.map((position) => snare(Math.round(position * QUARTER)));
}

describe('countsFor', () => {
  it.each([
    ['quarter notes', 1, '1 2 3 4'],
    ['8th notes', 2, '1 & 2 & 3 & 4 &'],
    ['16th notes', 4, '1 e & a 2 e & a 3 e & a 4 e & a'],
    ['8th note triplets', 3, '1 trip let 2 trip let 3 trip let 4 trip let'],
    [
      '16th note triplets',
      6,
      '1 trip let & trip let 2 trip let & trip let 3 trip let & trip let 4 trip let & trip let',
    ],
  ])('counts %s', (_, perQuarter, expected) => {
    expect(countsOf(every(QUARTER / perQuarter, 4 * perQuarter))).toBe(
      expected,
    );
  });

  it.each([
    ['an 8th and two 16ths', at(0, 1 / 2, 3 / 4), '1 & a'],
    [
      'a 16th triplet and two 16ths',
      at(0, 1 / 6, 1 / 3, 1 / 2, 3 / 4),
      '1 trip let & a',
    ],
    [
      'two 16ths and a 16th triplet',
      at(0, 1 / 4, 1 / 2, 2 / 3, 5 / 6),
      '1 e & trip let',
    ],
  ])('counts a Beat with %s', (_, notes, expected) => {
    expect(countsOf(notes)).toBe(`${expected} (2) (3) (4)`);
  });

  it('counts thirds as 8th triplets when 8th triplets place every Note', () => {
    expect(countsOf(at(1 / 3, 2 / 3))).toBe('(1) trip let (2) (3) (4)');
  });

  it('counts thirds as 16th triplets when another Note of the Beat needs them', () => {
    expect(countsOf(at(0, 1 / 3, 2 / 3, 5 / 6))).toBe(
      '1 let trip let (2) (3) (4)',
    );
  });

  it('chooses how to count thirds for each Beat', () => {
    expect(countsOf([...at(0, 1 / 6, 1 / 3), ...at(1, 4 / 3, 5 / 3)])).toBe(
      '1 trip let 2 trip let (3) (4)',
    );
    expect(countsOf([...at(0, 1 / 2), ...at(1, 5 / 3)])).toBe(
      '1 & 2 let (3) (4)',
    );
  });

  it('leaves 32nds between 16ths without a Count', () => {
    expect(countsOf(every(QUARTER / 8, 8))).toBe('1 e & a (2) (3) (4)');
  });

  it('counts only the number of a quintuplet or septuplet', () => {
    expect(countsOf(every(QUARTER / 5, 5))).toBe('1 (2) (3) (4)');
    expect(countsOf(every(QUARTER / 7, 7))).toBe('1 (2) (3) (4)');
  });

  it('counts Notes whose ticks are rounded', () => {
    const resolution = 100;
    const [measure] = makeDrumPart({
      resolution,
      timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
      notes: [0, 17, 33, 50, 67, 83].map((tick) => snare(tick)),
    }).measures;

    expect(
      countsFor(measure)
        .slice(0, 6)
        .map(({ text }) => text),
    ).toEqual(['1', 'trip', 'let', '&', 'trip', 'let']);
  });

  it('counts 8ths in 6/8, with "&" halfway and nothing elsewhere', () => {
    expect(countsOf(every(240, 6), [6, 8])).toBe('1 2 3 4 5 6');
    expect(countsOf(every(120, 12), [6, 8])).toBe('1 & 2 & 3 & 4 & 5 & 6 &');
    expect(countsOf(every(60, 4), [6, 8])).toBe('1 & (4)');
  });

  it('counts every 8th in 7/8 and 12/8', () => {
    expect(countsOf(every(240, 7), [7, 8])).toBe('1 2 3 4 5 6 7');
    expect(countsOf(every(240, 12), [12, 8])).toBe(
      '1 2 3 4 5 6 7 8 9 10 11 12',
    );
  });

  it('counts x/2 like x/4 and x/16 like x/8', () => {
    expect(countsOf(every(240, 4), [2, 2])).toBe('1 e & a (2)');
    expect(countsOf(every(60, 4), [5, 16])).toBe('1 & 2 & (3) (4) (5)');
    expect(countsOf(every(30, 4), [5, 16])).toBe('1 & (2) (3) (4) (5)');
  });

  it('counts a chord once', () => {
    expect(countsOf([snare(0), snare(0, { drum: 'kick' })])).toBe(
      '1 (2) (3) (4)',
    );
  });

  it('counts a Flam once, on its main note', () => {
    expect(countsOf([snare(240, { flam: true })])).toBe('(1) & (2) (3) (4)');
    expect(countsOf([snare(232), snare(240)])).toBe('(1) & (2) (3) (4)');
  });

  it('has only the numbers of silent Beats, and no other silent Count', () => {
    expect(countsOf(at(1 / 4, 3 / 4))).toBe('(1) e a (2) (3) (4)');
    expect(countsOf([], [4, 4])).toBe('(1) (2) (3) (4)');
  });

  it('has the silent numbers of the Beats of the time signature', () => {
    expect(countsOf([], [6, 8])).toBe('(1) (4)');
    expect(countsOf([], [12, 8])).toBe('(1) (4) (7) (10)');
    expect(countsOf([], [7, 8])).toBe('(1) (2) (3) (4) (5) (6) (7)');
    expect(countsOf([snare(240)], [6, 8])).toBe('(1) 2 (4)');
  });

  it('counts from the start of the Measure', () => {
    const { measures } = makeDrumPart({
      timeSignatures: [
        { tick: 0, numerator: 3, denominator: 4 },
        { tick: 1440, numerator: 4, denominator: 4 },
      ],
      notes: [snare(1440), snare(2160)],
    });

    expect(countsFor(measures[1])).toEqual([
      { tick: 1440, text: '1', silent: false },
      { tick: 1920, text: '2', silent: true },
      { tick: 2160, text: '&', silent: false },
      { tick: 2400, text: '3', silent: true },
      { tick: 2880, text: '4', silent: true },
    ]);
  });
});
