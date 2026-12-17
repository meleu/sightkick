import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeStore, lastReply, makeEvent, makeStore } from './test-support';
import { SongCatalog } from '../SongCatalog';

const storeHolder = vi.hoisted(() => ({
  current: undefined as FakeStore | undefined,
}));
const dialogHolder = vi.hoisted(() => ({
  result: { canceled: false, filePaths: [] as string[] },
}));

vi.mock('../AppState', () => ({
  appState: {
    get catalog() {
      return new SongCatalog(storeHolder.current!);
    },
  },
}));

vi.mock('electron', () => ({
  dialog: { showOpenDialog: () => Promise.resolve(dialogHolder.result) },
}));

const { rescanSongs } = await import('./rescanSongs');

function writeSong(root: string, folder: string) {
  const dir = path.join(root, folder);

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'song.ini'), `[Song]\nname = ${folder}\n`);
  fs.writeFileSync(path.join(dir, 'notes.chart'), '[Song]\n{\n}\n');
}

describe('rescanSongs', () => {
  let library: string;

  beforeEach(() => {
    library = fs.mkdtempSync(path.join(os.tmpdir(), 'rescan-'));
    dialogHolder.result = { canceled: false, filePaths: [library] };
  });

  afterEach(() => {
    fs.rmSync(library, { recursive: true, force: true });
  });

  it('does nothing when the folder dialog is canceled', async () => {
    dialogHolder.result = { canceled: true, filePaths: [] };
    storeHolder.current = makeStore({ songs: {} });

    const event = makeEvent();

    await rescanSongs(event as never, true);

    expect(event.replies).toHaveLength(0);
  });

  it('scans the chosen folder and replies with the found songs', async () => {
    writeSong(library, 'Song A');
    writeSong(library, 'Song B');
    storeHolder.current = makeStore({ songs: {} });

    const event = makeEvent();

    await rescanSongs(event as never, true);

    expect(storeHolder.current.get('lastOpenedPath')).toBe(library);

    const final = lastReply(event, 'rescan-songs')!.args[0] as {
      songs: { name: string; updatedAt: string }[];
      lastOpenedPath: string;
    };

    expect(final.songs.map((s) => s.name).sort()).toEqual(['Song A', 'Song B']);
    expect(final.lastOpenedPath).toBe(library);
    expect(final.songs[0].updatedAt).toMatch(/^\d{4}-/);

    const storedSongs = Object.values(
      storeHolder.current.get('songs') as Record<
        string,
        { updatedAt?: string }
      >,
    );

    expect(storedSongs[0].updatedAt).toBe(final.songs[0].updatedAt);
  });

  it('reuses the stored library path when not asked for a new directory', async () => {
    writeSong(library, 'Song A');
    storeHolder.current = makeStore({ lastOpenedPath: library, songs: {} });

    const event = makeEvent();

    await rescanSongs(event as never, false);

    const final = lastReply(event, 'rescan-songs')!.args[0] as {
      lastOpenedPath: string;
    };

    expect(final.lastOpenedPath).toBe(library);
  });

  it('replies with an error when the library folder is missing', async () => {
    const missing = path.join(library, 'unplugged');

    storeHolder.current = makeStore({ lastOpenedPath: missing, songs: {} });

    const event = makeEvent();

    await rescanSongs(event as never, false);

    expect(event.replies).toEqual([
      {
        channel: 'rescan-songs',
        args: [{ error: `Library folder "${missing}" not found` }],
      },
    ]);
  });

  it('replies with an error when the scan throws', async () => {
    const base = makeStore({});

    storeHolder.current = {
      ...base,
      get: (key: string) => {
        if (key === 'songs') {
          throw new Error('scan failed');
        }

        return base.get(key);
      },
    };

    const event = makeEvent();

    await rescanSongs(event as never, true);

    expect(lastReply(event, 'rescan-songs')!.args[0]).toEqual({
      error: 'scan failed',
    });
  });
});
