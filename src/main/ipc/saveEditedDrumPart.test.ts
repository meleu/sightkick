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

const { saveEditedDrumPart } = await import('./saveEditedDrumPart');
const editedDrumPart: EditedDrumPart = {
  fingerprint: { chartHash: 'abc', proDrums: true, fiveLaneDrums: false },
  measures: { 2: [] },
};

describe('saveEditedDrumPart', () => {
  it('replies with the updated song', () => {
    storeHolder.current = makeStore({ songs: { abc: { id: 'abc' } } });

    const event = makeEvent();

    saveEditedDrumPart(event as never, {
      id: 'abc',
      difficulty: 'expert',
      editedDrumPart,
    });

    expect(lastReply(event, 'save-edited-drum-part')!.args[0]).toMatchObject({
      id: 'abc',
      editedDrumParts: { expert: editedDrumPart },
    });
  });

  it('replies with an error when the song is unknown', () => {
    storeHolder.current = makeStore({ songs: {} });

    const event = makeEvent();

    saveEditedDrumPart(event as never, {
      id: 'nope',
      difficulty: 'expert',
      editedDrumPart,
    });

    expect(lastReply(event, 'save-edited-drum-part')!.args[0]).toEqual({
      error: 'Song "nope" not found',
    });
  });
});
