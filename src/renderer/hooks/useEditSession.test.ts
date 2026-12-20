import { ReactNode, createElement } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App as AntdApp } from 'antd';
import { Difficulty } from 'scan-chart';
import { TWO_DIFFICULTY_CHART } from '../views/test-support';
import { useDrumPart } from './useDrumPart';
import { useEditSession } from './useEditSession';

function wrapper({ children }: { children: ReactNode }) {
  return createElement(AntdApp, undefined, children);
}

const fileData = Buffer.from(TWO_DIFFICULTY_CHART);

/** The edit session of one difficulty, opened as the Song view opens it. */
function useEditSessionOf(difficulty: Difficulty) {
  const original = useDrumPart({
    fileData,
    format: 'chart',
    fiveLaneDrums: false,
    proDrums: true,
    difficulty,
  });

  return useEditSession(original);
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
});
