import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const { loadSongList } = await import('./loadSongList');

describe('loadSongList', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'library-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('replies empty when no library path is set', async () => {
    storeHolder.current = makeStore({});

    const event = makeEvent();

    await loadSongList(event as never);

    expect(lastReply(event, 'load-song-list')!.args[0]).toEqual({
      songs: [],
      lastOpenedPath: null,
    });
  });

  it('replies empty when the stored library path no longer exists', async () => {
    storeHolder.current = makeStore({
      lastOpenedPath: path.join(root, 'gone'),
    });

    const event = makeEvent();

    await loadSongList(event as never);

    expect(lastReply(event, 'load-song-list')!.args[0]).toMatchObject({
      songs: [],
    });
  });

  it('replies with the songs and the library path', async () => {
    fs.writeFileSync(path.join(root, 'song.ini'), '');
    fs.writeFileSync(path.join(root, 'notes.chart'), '');
    storeHolder.current = makeStore({
      lastOpenedPath: root,
      songs: { a: { id: 'a', dir: root } },
    });

    const event = makeEvent();

    await loadSongList(event as never);

    expect(lastReply(event, 'load-song-list')!.args[0]).toMatchObject({
      songs: [{ id: 'a' }],
      lastOpenedPath: root,
    });
  });

  it('replies with an error when the stored songs cannot be read', async () => {
    const base = makeStore({ lastOpenedPath: root });

    storeHolder.current = {
      ...base,
      get: (key: string) => {
        if (key === 'songs') {
          throw new Error('corrupt store');
        }

        return base.get(key);
      },
    };

    const event = makeEvent();

    await loadSongList(event as never);

    expect(lastReply(event, 'load-song-list')!.args[0]).toEqual({
      error: 'corrupt store',
    });
  });
});
