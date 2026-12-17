import { describe, expect, it, vi } from 'vitest';
import { FakeStore, lastReply, makeEvent, makeStore } from './test-support';
import { SongCatalog } from '../SongCatalog';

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

    recordScore(event as never, { id: 'abc', difficulty: 'expert', score });

    expect(lastReply(event, 'record-score')!.args[0]).toMatchObject({
      id: 'abc',
      scoreData: { expert: score },
    });
  });

  it('replies with an error when the song is unknown', () => {
    storeHolder.current = makeStore({ songs: {} });

    const event = makeEvent();

    recordScore(event as never, { id: 'nope', difficulty: 'expert', score });

    expect(lastReply(event, 'record-score')!.args[0]).toEqual({
      error: 'Song "nope" not found',
    });
  });
});
