import { describe, expect, it, vi } from 'vitest';
import { FakeStore, lastReply, makeEvent, makeStore } from './test-support';
import { SongCatalog } from '../SongCatalog';
import { EditedDrumPart } from '../../types';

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

const { discardEditedDrumPart } = await import('./discardEditedDrumPart');
const editedDrumPart: EditedDrumPart = {
  fingerprint: { chartHash: 'abc', proDrums: true, fiveLaneDrums: false },
  measures: { 2: [] },
};

describe('discardEditedDrumPart', () => {
  it('replies with the song left without the difficulty’s edits', () => {
    storeHolder.current = makeStore({
      songs: {
        abc: {
          id: 'abc',
          editedDrumParts: { expert: editedDrumPart, easy: editedDrumPart },
        },
      },
    });

    const event = makeEvent();

    discardEditedDrumPart(event as never, { id: 'abc', difficulty: 'expert' });

    expect(lastReply(event, 'discard-edited-drum-part')!.args[0]).toMatchObject(
      { id: 'abc', editedDrumParts: { easy: editedDrumPart } },
    );
  });

  it('replies with an error when the song is unknown', () => {
    storeHolder.current = makeStore({ songs: {} });

    const event = makeEvent();

    discardEditedDrumPart(event as never, { id: 'nope', difficulty: 'expert' });

    expect(lastReply(event, 'discard-edited-drum-part')!.args[0]).toEqual({
      error: 'Song "nope" not found',
    });
  });
});
