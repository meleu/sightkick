import { ReactNode, createElement } from 'react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App as AntdApp } from 'antd';
import { Difficulty } from 'scan-chart';
import { DrumPartFingerprint, Song } from '../../types';
import { installIpcMock } from './test-support';
import { useEditedDrumPart } from './useEditedDrumPart';

const fingerprint: DrumPartFingerprint = {
  chartHash: 'abc',
  proDrums: true,
  fiveLaneDrums: false,
};
const kick = {
  tick: 0,
  drum: 'kick',
  accent: false,
  ghost: false,
  doubleKick: false,
  flam: false,
} as const;
const song = { id: 'song-1' } as Song;

function wrapper({ children }: { children: ReactNode }) {
  return createElement(AntdApp, undefined, children);
}

beforeEach(() => {
  installIpcMock();
});

describe('useEditedDrumPart', () => {
  it('picks up the edits it saved when the difficulty comes back', () => {
    const { result, rerender } = renderHook(
      ({ difficulty }: { difficulty: Difficulty }) =>
        useEditedDrumPart({ id: 'song-1', difficulty, song, fingerprint }),
      { wrapper, initialProps: { difficulty: 'expert' } },
    );

    act(() => result.current.save({ 0: [kick] }));
    rerender({ difficulty: 'hard' });

    expect(result.current.stored).toBeUndefined();

    rerender({ difficulty: 'expert' });

    expect(result.current.stored).toEqual({ 0: [kick] });
  });
});
