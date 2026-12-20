import { ReactNode, createElement } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App as AntdApp } from 'antd';
import { Difficulty } from 'scan-chart';
import { TWO_DIFFICULTY_CHART } from '../views/test-support';
import { useDrumPart } from './useDrumPart';
import { useEditSession } from './useEditSession';

type Options = Parameters<typeof useEditSession>[1];

function wrapper({ children }: { children: ReactNode }) {
  return createElement(AntdApp, undefined, children);
}

const fileData = Buffer.from(TWO_DIFFICULTY_CHART);

/** The edit session of one difficulty, opened as the Song view opens it. */
function useEditSessionOf(difficulty: Difficulty, options?: Options) {
  const original = useDrumPart({
    fileData,
    format: 'chart',
    fiveLaneDrums: false,
    proDrums: true,
    difficulty,
  });

  return useEditSession(original, options);
}

describe('useEditSession', () => {
  it('keeps each difficulty its own history through a difficulty switch', () => {
    const { result, rerender } = renderHook(
      ({ difficulty }: { difficulty: Difficulty }) =>
        useEditSessionOf(difficulty),
      { wrapper, initialProps: { difficulty: 'expert' as Difficulty } },
    );

    act(() => {
      result.current.addNote(0, 96, 'snare');
    });
    rerender({ difficulty: 'hard' });

    expect(result.current.canUndo).toBe(false);

    rerender({ difficulty: 'expert' });

    expect(result.current.canUndo).toBe(true);

    act(() => {
      result.current.undo();
    });

    expect(
      result.current.drumPart?.notesIn(0).map(({ tick, drum }) => [tick, drum]),
    ).toEqual([[0, 'snare']]);
  });

  it('pastes a Measure copied on another difficulty, and saves it', () => {
    const onChange = vi.fn();
    const { result, rerender } = renderHook(
      ({ difficulty }: { difficulty: Difficulty }) =>
        useEditSessionOf(difficulty, { onChange }),
      { wrapper, initialProps: { difficulty: 'expert' as Difficulty } },
    );

    act(() => {
      result.current.copyMeasure(0);
    });
    rerender({ difficulty: 'hard' });

    expect(result.current.pasteBlockerFor(0)).toBeUndefined();

    act(() => {
      result.current.pasteMeasure(0);
    });

    const pasted = [
      {
        tick: 0,
        drum: 'snare',
        accent: false,
        ghost: false,
        doubleKick: false,
        flam: false,
      },
    ];

    expect(result.current.drumPart?.notesIn(0)).toEqual(pasted);
    expect(onChange).toHaveBeenLastCalledWith({ 0: pasted });
    expect(result.current.canUndo).toBe(true);
  });

  it('has nothing to paste until a Measure is copied', () => {
    const { result } = renderHook(() => useEditSessionOf('expert'), {
      wrapper,
    });

    expect(result.current.pasteBlockerFor(0)).toBe('nothing-copied');
  });
});
