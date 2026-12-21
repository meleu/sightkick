import { describe, expect, it, vi } from 'vitest';
import { FakeStore, lastReply, makeEvent, makeStore } from './test-support';
import { SongCatalog } from '../SongCatalog';
import { Song } from '../../types';

const storeHolder = vi.hoisted(() => ({
  current: undefined as FakeStore | undefined,
}));

vi.mock('../AppState', () => ({
  appState: {
    get catalog() {
      return new SongCatalog(storeHolder.current!);
    },
  },
}));

const { recordScore } = await import('./recordScore');
const score = { hitNotes: 9, totalNotes: 10, falseHits: 0 };

describe('recordScore', () => {
  it('replies with the updated song', () => {
    storeHolder.current = makeStore({ songs: { abc: { id: 'abc' } } });

    const event = makeEvent();

    recordScore(event as never, {
      id: 'abc',
      difficulty: 'expert',
      score,
      drumPart: { kind: 'original' },
    });

    expect(lastReply(event, 'record-score')!.args[0]).toMatchObject({
      id: 'abc',
      scoreData: { expert: score },
    });
  });

  it('records a run on an Edited Drum part to its own High score', () => {
    const fingerprint = {
      chartHash: 'abc',
      proDrums: true,
      fiveLaneDrums: false,
    };
    const part = { fingerprint, measures: { 0: [] } };

    storeHolder.current = makeStore({
      songs: { abc: { id: 'abc', editedDrumParts: { expert: part } } },
    });

    const event = makeEvent();

    recordScore(event as never, {
      id: 'abc',
      difficulty: 'expert',
      score,
      drumPart: { kind: 'edited', fingerprint },
    });

    const song = lastReply(event, 'record-score')!.args[0] as Song;

    expect(song).toMatchObject({
      editedDrumParts: { expert: { ...part, highScore: score } },
    });
    expect(song.scoreData).toBeUndefined();
  });

  it('replies with an error when the song is unknown', () => {
    storeHolder.current = makeStore({ songs: {} });

    const event = makeEvent();

    recordScore(event as never, {
      id: 'nope',
      difficulty: 'expert',
      score,
      drumPart: { kind: 'original' },
    });

    expect(lastReply(event, 'record-score')!.args[0]).toEqual({
      error: 'Song "nope" not found',
    });
  });
});
