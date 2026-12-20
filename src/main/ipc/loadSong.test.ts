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

const { loadSong } = await import('./loadSong');

describe('loadSong', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'load-song-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('replies with the song metadata and the raw chart bytes', () => {
    fs.writeFileSync(path.join(dir, 'notes.mid'), 'MIDI-BYTES');
    storeHolder.current = makeStore({
      songs: { abc: { id: 'abc', dir, format: 'mid' } },
    });

    const event = makeEvent();

    loadSong(event as never, 'abc');

    const reply = lastReply(event, 'load-song')!;
    const payload = reply.args[0] as {
      data: { id: string };
      fileData: Buffer;
      fingerprint: { chartHash: string };
    };

    expect(payload.data.id).toBe('abc');
    expect(payload.fileData.toString()).toBe('MIDI-BYTES');
    expect(payload.fingerprint.chartHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('replies with an error when the song is not in the store', () => {
    storeHolder.current = makeStore({ songs: {} });

    const event = makeEvent();

    loadSong(event as never, 'missing');

    expect(lastReply(event, 'load-song')!.args[0]).toEqual({
      error: 'Song "missing" not found',
    });
  });
});
