import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SongCatalog } from './SongCatalog';
import { FakeStore, makeStore } from './ipc/test-support';
import { toAssetUrl } from './util';
import { EditedDrumPart, ScoreData, SongData } from '../types';

const DRUM_TRACK = '{\n  0 = N 0 0\n  192 = N 1 0\n}\n';
const GOOD_RUN: ScoreData = { hitNotes: 9, totalNotes: 10, falseHits: 0 };
const BAD_RUN: ScoreData = { hitNotes: 2, totalNotes: 10, falseHits: 0 };

function chartWith(...tracks: string[]) {
  return [
    '[Song]\n{\n  Resolution = 192\n}\n',
    '[SyncTrack]\n{\n  0 = TS 4\n  0 = B 120000\n}\n',
    ...tracks.map((track) => `[${track}]\n${DRUM_TRACK}`),
  ].join('');
}

let root: string;
let library: string;
let store: FakeStore;
let catalog: SongCatalog;

function openCatalog(data: Record<string, unknown>) {
  store = makeStore(data);
  catalog = new SongCatalog(store);
}

function writeSong(
  folder: string,
  { idFile, ini = '' }: { idFile?: string; ini?: string } = {},
) {
  const dir = path.join(library, folder);

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'song.ini'),
    `[Song]\nname = ${path.basename(folder)}\n${ini}`,
  );
  fs.writeFileSync(path.join(dir, 'notes.chart'), chartWith('ExpertDrums'));

  if (idFile) {
    fs.writeFileSync(
      path.join(dir, '.sightkick'),
      JSON.stringify({ id: idFile }),
    );
  }

  return dir;
}

async function rescan() {
  await catalog.rescan(() => {});

  return songsByName();
}

function songsByName() {
  return Object.fromEntries(catalog.list().songs.map((s) => [s.name, s]));
}

const FINGERPRINT = { chartHash: 'abc', proDrums: true, fiveLaneDrums: false };
const KICK = {
  tick: 0,
  drum: 'kick',
  accent: false,
  ghost: false,
  doubleKick: false,
  flam: false,
} as const;
const EXPERT_EDITS: EditedDrumPart = {
  fingerprint: FINGERPRINT,
  measures: { 3: [KICK] },
};
const EDITS = { expert: EXPERT_EDITS };

/** Stores an Edited Drum part in a song's record, as a writer would. */
function storeEdits(id: string) {
  const songs = store.get('songs') as Record<string, SongData>;

  store.set('songs', {
    ...songs,
    [id]: { ...songs[id], editedDrumParts: EDITS },
  });
}

function storedRecord(id: string) {
  return (store.get('songs') as Record<string, SongData>)[id];
}

/** Runs `action` once, while the rescan has given way to other work. */
async function rescanWhile(action: () => void) {
  let ran = false;

  await catalog.rescan(({ current }) => {
    if (current > 0 && !ran) {
      ran = true;
      setImmediate(action);
    }
  });
  expect(ran).toBe(true);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-'));
  library = path.join(root, 'library');
  fs.mkdirSync(library);
  openCatalog({ lastOpenedPath: library });
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('refreshing a song', () => {
  it('keeps the like and scores, including those saved since it was last read', async () => {
    const dir = writeSong('Song');
    const { id } = (await rescan()).Song;

    catalog.setLike(id, true);
    catalog.recordScore(id, 'expert', GOOD_RUN);
    fs.writeFileSync(path.join(dir, 'drums.mp3'), '');

    const refreshed = catalog.refresh(id);

    expect(refreshed.audio.map((a) => a.name)).toEqual(['drums']);
    expect(refreshed.liked).toBe(true);
    expect(refreshed.scoreData).toEqual({ expert: GOOD_RUN });
    expect(songsByName().Song).toEqual(refreshed);
  });

  it('keeps every player data field, not only the like and scores', async () => {
    writeSong('Song');

    const { id } = (await rescan()).Song;

    storeEdits(id);
    catalog.refresh(id);

    expect(storedRecord(id).editedDrumParts).toEqual(EDITS);
  });

  it('refuses an unknown song', () => {
    expect(() => catalog.refresh('nope')).toThrow('Song "nope" not found');
  });

  it('leaves the record alone when the folder is missing', async () => {
    const dir = writeSong('Song');
    const { id } = (await rescan()).Song;

    fs.rmSync(dir, { recursive: true });

    expect(() => catalog.refresh(id)).toThrow();
    expect(catalog.find(id)?.name).toBe('Song');
  });
});

describe('changes made while a rescan is running', () => {
  it('keeps a like and a score', async () => {
    writeSong('A');
    writeSong('B');

    const { id } = (await rescan()).A;

    await rescanWhile(() => {
      catalog.setLike(id, true);
      catalog.recordScore(id, 'expert', GOOD_RUN);
    });

    expect(songsByName().A).toMatchObject({
      liked: true,
      scoreData: { expert: GOOD_RUN },
    });
  });

  it('keeps a downloaded song', async () => {
    writeSong('A');
    writeSong('B');

    await rescanWhile(() => catalog.addDownload('md5', writeSong('New')));

    expect(songsByName().New.id).toBe('md5');
    expect(Object.keys(songsByName()).sort()).toEqual(['A', 'B', 'New']);
  });

  it('keeps the audio of a song whose stems were split', async () => {
    const dir = writeSong('A');

    fs.writeFileSync(path.join(dir, 'mix.ogg'), '');
    writeSong('B');

    const { id } = (await rescan()).A;

    await rescanWhile(() => {
      fs.rmSync(path.join(dir, 'mix.ogg'));
      fs.writeFileSync(path.join(dir, 'drums.mp3'), '');
      catalog.refresh(id);
    });

    expect(songsByName().A.audio.map((a) => a.name)).toEqual(['drums']);
  });
});

describe('missing folders', () => {
  it('rejects a rescan of a missing Library and changes nothing', async () => {
    writeSong('Song');

    const before = await rescan();

    catalog.setLike(before.Song.id, true);
    fs.renameSync(library, `${library}-unplugged`);

    await expect(rescan()).rejects.toThrow();
    expect(catalog.list()).toEqual({ library: null, songs: [] });

    fs.renameSync(`${library}-unplugged`, library);

    expect(songsByName().Song).toEqual({ ...before.Song, liked: true });
  });

  it.each([
    ['folder', ''],
    ['chart', 'notes.chart'],
    ['song.ini', 'song.ini'],
  ])(
    'hides a song whose %s is missing until it returns, with its player data',
    async (_what, file) => {
      const dir = writeSong('Song');
      const { id } = (await rescan()).Song;

      catalog.setLike(id, true);
      catalog.recordScore(id, 'expert', GOOD_RUN);

      const target = path.join(dir, file);
      const away = path.join(root, 'away');

      fs.renameSync(target, away);
      expect(await rescan()).toEqual({});

      fs.renameSync(away, target);
      expect((await rescan()).Song).toMatchObject({
        id,
        liked: true,
        scoreData: { expert: GOOD_RUN },
      });
    },
  );
});

describe('moved and copied folders', () => {
  it('keeps the player data of a moved song that has an id file', async () => {
    const dir = writeSong('Old', { idFile: 'md5' });

    await rescan();
    catalog.setLike('md5', true);
    catalog.recordScore('md5', 'expert', GOOD_RUN);
    fs.renameSync(dir, path.join(library, 'New'));
    await rescan();

    expect(catalog.list().songs).toMatchObject([
      {
        id: 'md5',
        dir: path.join(library, 'New'),
        liked: true,
        scoreData: { expert: GOOD_RUN },
      },
    ]);
  });

  it('keeps every player data field of a rescanned or moved song', async () => {
    const dir = writeSong('Old', { idFile: 'md5' });

    await rescan();
    storeEdits('md5');
    await rescan();

    expect(storedRecord('md5').editedDrumParts).toEqual(EDITS);

    fs.renameSync(dir, path.join(library, 'New'));
    await rescan();

    expect(storedRecord('md5')).toMatchObject({
      dir: path.join(library, 'New'),
      editedDrumParts: EDITS,
    });
  });

  it('starts a moved song without an id file afresh, and leaves the folder unmarked', async () => {
    const dir = writeSong('Old');
    const { id } = (await rescan()).Old;

    catalog.setLike(id, true);
    fs.renameSync(dir, path.join(library, 'New'));
    await rescan();

    const { songs } = catalog.list();

    expect(songs).toHaveLength(1);
    expect(songs[0].id).not.toBe(id);
    expect(songs[0].liked).toBeUndefined();
    expect(fs.existsSync(path.join(library, 'New', '.sightkick'))).toBe(false);
  });

  it('makes a copy a new song without player data', async () => {
    writeSong('Original', { idFile: 'md5' });
    await rescan();
    catalog.setLike('md5', true);
    writeSong('A copy', { idFile: 'md5' });

    const first = await rescan();

    expect(first.Original).toMatchObject({ id: 'md5', liked: true });
    expect(first['A copy'].id).not.toBe('md5');
    expect(first['A copy'].liked).toBeUndefined();

    // Both keep their identity from then on.
    expect(await rescan()).toEqual(first);
  });

  it('gives a shared id and its player data to the first folder by path', async () => {
    const dir = writeSong('Old', { idFile: 'md5' });

    await rescan();
    catalog.setLike('md5', true);
    fs.rmSync(dir, { recursive: true });
    writeSong('C', { idFile: 'md5' });
    writeSong('B', { idFile: 'md5' });

    const { B, C } = await rescan();

    expect(B).toMatchObject({ id: 'md5', liked: true });
    expect(C.id).not.toBe('md5');
    expect(C.liked).toBeUndefined();
  });

  it('matches by path before id file', async () => {
    const dir = writeSong('Song');
    const { id } = (await rescan()).Song;

    fs.writeFileSync(path.join(dir, '.sightkick'), '{"id":"other"}');

    expect((await rescan()).Song.id).toBe(id);
  });

  it('does not mistake the same folder under another path for a copy', async () => {
    const link = path.join(root, 'link');

    writeSong('Song', { idFile: 'md5' });
    await rescan();
    catalog.setLike('md5', true);
    fs.symlinkSync(library, link, 'junction');
    catalog.selectLibrary(link);

    expect((await rescan()).Song).toMatchObject({ id: 'md5', liked: true });
  });

  it('ignores an unreadable id file', async () => {
    const dir = writeSong('Song');

    fs.writeFileSync(path.join(dir, '.sightkick'), 'garbage');

    expect((await rescan()).Song.id).toBeTruthy();
  });
});

describe('recording a score', () => {
  beforeEach(() => {
    openCatalog({
      lastOpenedPath: library,
      songs: { a: { id: 'a', dir: writeSong('A'), name: 'A' } },
    });
  });

  const stored = () => catalog.find('a')?.scoreData;

  it('keeps the better score when a retry is worse', () => {
    catalog.recordScore('a', 'expert', GOOD_RUN);

    expect(catalog.recordScore('a', 'expert', BAD_RUN).scoreData).toEqual({
      expert: GOOD_RUN,
    });
    expect(stored()).toEqual({ expert: GOOD_RUN });
  });

  it('replaces a worse score', () => {
    catalog.recordScore('a', 'expert', BAD_RUN);
    catalog.recordScore('a', 'expert', GOOD_RUN);

    expect(stored()).toEqual({ expert: GOOD_RUN });
  });

  it('keeps the earlier score on a tie', () => {
    catalog.recordScore('a', 'expert', GOOD_RUN);
    catalog.recordScore('a', 'expert', {
      hitNotes: 18,
      totalNotes: 20,
      falseHits: 0,
    });

    expect(stored()).toEqual({ expert: GOOD_RUN });
  });

  it('ignores a run with no hits', () => {
    const run = { hitNotes: 0, totalNotes: 10, falseHits: 0 };

    expect(
      catalog.recordScore('a', 'expert', run).scoreData?.expert,
    ).toBeUndefined();
    expect(stored()?.expert).toBeUndefined();
  });

  it('keeps each difficulty apart', () => {
    catalog.recordScore('a', 'easy', GOOD_RUN);
    catalog.recordScore('a', 'expert', BAD_RUN);

    expect(stored()).toEqual({ easy: GOOD_RUN, expert: BAD_RUN });
  });

  it('refuses an unknown song', () => {
    expect(() => catalog.recordScore('nope', 'expert', GOOD_RUN)).toThrow(
      'Song "nope" not found',
    );
  });
});

describe('the Edited High score', () => {
  beforeEach(() => {
    openCatalog({
      lastOpenedPath: library,
      songs: { a: { id: 'a', dir: writeSong('A'), name: 'A' } },
    });
    catalog.saveEditedDrumPart('a', 'expert', EXPERT_EDITS);
  });

  const edited = () => catalog.find('a')?.editedDrumParts?.expert;
  const original = () => catalog.find('a')?.scoreData;
  const playEdited = (score: ScoreData) =>
    catalog.recordScore('a', 'expert', score, {
      kind: 'edited',
      fingerprint: FINGERPRINT,
    });

  it('records a run on the Edited Drum part to its own High score', () => {
    const song = playEdited(GOOD_RUN);

    expect(song.editedDrumParts?.expert?.highScore).toEqual(GOOD_RUN);
    expect(edited()).toEqual({ ...EXPERT_EDITS, highScore: GOOD_RUN });
    expect(original()).toBeUndefined();
  });

  it('keeps the better Edited run, as the Original does', () => {
    playEdited(GOOD_RUN);
    playEdited(BAD_RUN);
    expect(edited()?.highScore).toEqual(GOOD_RUN);

    playEdited({ hitNotes: 0, totalNotes: 10, falseHits: 0 });
    expect(edited()?.highScore).toEqual(GOOD_RUN);
  });

  it('keeps the Original High score apart', () => {
    catalog.recordScore('a', 'expert', BAD_RUN);
    playEdited(GOOD_RUN);
    catalog.recordScore('a', 'expert', BAD_RUN);

    expect(original()).toEqual({ expert: BAD_RUN });
    expect(edited()?.highScore).toEqual(GOOD_RUN);
  });

  it('clears the Edited High score on any change to its Notes', () => {
    const later = { fingerprint: FINGERPRINT, measures: { 3: [] } };

    playEdited(GOOD_RUN);
    catalog.saveEditedDrumPart('a', 'expert', later);

    expect(edited()).toEqual(later);
  });

  it('never takes a High score from the edits sent with a change', () => {
    catalog.saveEditedDrumPart('a', 'expert', {
      ...EXPERT_EDITS,
      highScore: GOOD_RUN,
    });

    expect(edited()).toEqual(EXPERT_EDITS);
  });

  it('brings back the Original High score on reverting the whole Drum part', () => {
    catalog.recordScore('a', 'expert', BAD_RUN);
    playEdited(GOOD_RUN);
    catalog.saveEditedDrumPart('a', 'expert', {
      fingerprint: FINGERPRINT,
      measures: {},
    });

    expect(edited()).toBeUndefined();
    expect(original()).toEqual({ expert: BAD_RUN });
  });

  it('goes with the edits when they are discarded', () => {
    playEdited(GOOD_RUN);
    catalog.discardEditedDrumPart('a', 'expert');
    catalog.saveEditedDrumPart('a', 'expert', EXPERT_EDITS);

    expect(edited()?.highScore).toBeUndefined();
  });

  it('refuses a run on edits that are no longer stored', () => {
    catalog.discardEditedDrumPart('a', 'expert');

    expect(() => playEdited(GOOD_RUN)).toThrow('Edited Drum part');
    expect(original()).toBeUndefined();
  });

  it('refuses a run on edits that are outdated', () => {
    expect(() =>
      catalog.recordScore('a', 'expert', GOOD_RUN, {
        kind: 'edited',
        fingerprint: { ...FINGERPRINT, chartHash: 'def' },
      }),
    ).toThrow('Edited Drum part');
    expect(edited()?.highScore).toBeUndefined();
    expect(original()).toBeUndefined();
  });

  it('keeps the Edited High score through a rescan', async () => {
    playEdited(GOOD_RUN);
    await rescan();

    expect(edited()?.highScore).toEqual(GOOD_RUN);
  });
});

describe('drum difficulties', () => {
  function touch(file: string, date: string) {
    fs.utimesSync(file, new Date(date), new Date(date));
  }

  it('re-reads them when the chart changes', async () => {
    const chart = path.join(writeSong('Song'), 'notes.chart');

    touch(chart, '2020-01-01');
    expect((await rescan()).Song.drumDifficulties).toEqual(['expert']);

    fs.writeFileSync(chart, chartWith('ExpertDrums', 'HardDrums'));
    touch(chart, '2021-01-01');
    expect((await rescan()).Song.drumDifficulties).toEqual(['hard', 'expert']);
  });

  it('does not re-read them while the modified date is the same', async () => {
    const chart = path.join(writeSong('Song'), 'notes.chart');

    touch(chart, '2020-01-01');
    await rescan();
    fs.writeFileSync(chart, chartWith('HardDrums'));
    touch(chart, '2020-01-01');

    expect((await rescan()).Song.drumDifficulties).toEqual(['expert']);
  });

  it('re-reads them once for a record without a chart date', async () => {
    const dir = writeSong('Song');

    openCatalog({
      lastOpenedPath: library,
      songs: { a: { id: 'a', dir, drumDifficulties: ['easy'] } },
    });

    expect((await rescan()).Song.drumDifficulties).toEqual(['expert']);
  });

  it('re-reads them when notes.mid takes over from notes.chart', async () => {
    const dir = writeSong('Song');

    touch(path.join(dir, 'notes.chart'), '2020-01-01');
    await rescan();
    fs.writeFileSync(path.join(dir, 'notes.mid'), 'not a real midi file');
    touch(path.join(dir, 'notes.mid'), '2020-01-01');

    expect((await rescan()).Song).toMatchObject({
      format: 'mid',
      drumDifficulties: [],
    });
  });

  it('tries again after a chart that could not be read', async () => {
    const chart = path.join(writeSong('Song'), 'notes.chart');

    fs.rmSync(chart);
    fs.mkdirSync(chart);
    touch(chart, '2020-01-01');
    expect((await rescan()).Song.drumDifficulties).toEqual([]);

    fs.rmdirSync(chart);
    fs.writeFileSync(chart, chartWith('ExpertDrums'));
    touch(chart, '2020-01-01');
    expect((await rescan()).Song.drumDifficulties).toEqual(['expert']);
  });

  it('reports none when no drums are charted', async () => {
    const dir = writeSong('Song');

    fs.writeFileSync(path.join(dir, 'notes.chart'), chartWith('ExpertSingle'));

    expect((await rescan()).Song.drumDifficulties).toEqual([]);
  });
});

describe('selecting and rescanning a Library', () => {
  it('remembers the selected Library', () => {
    const other = path.join(root, 'other');

    catalog.selectLibrary(other);

    expect(catalog.library).toBe(other);
    expect(new SongCatalog(store).library).toBe(other);
  });

  it('refuses to rescan when no Library is selected', async () => {
    openCatalog({});

    await expect(rescan()).rejects.toThrow('No library folder selected');
  });

  it('reports progress through to the total', async () => {
    writeSong('A');
    writeSong('nested/B');

    const progress: unknown[] = [];

    await catalog.rescan((p) => progress.push(p));

    expect(progress).toEqual([
      { current: 0, total: 2 },
      { current: 1, total: 2 },
      { current: 2, total: 2 },
    ]);
  });

  it('keeps the songs of other Libraries, and lists only the selected one', async () => {
    const other = path.join(root, 'other');

    writeSong('Song');
    await rescan();
    fs.mkdirSync(other);
    catalog.selectLibrary(other);
    expect(await rescan()).toEqual({});

    catalog.selectLibrary(library);
    expect(Object.keys(songsByName())).toEqual(['Song']);
  });

  it('lists nothing when no Library is selected', () => {
    openCatalog({});

    expect(catalog.list()).toEqual({ library: null, songs: [] });
  });
});

describe('downloads', () => {
  it('marks the folder and adds the song', () => {
    const dir = writeSong('Song');
    const song = catalog.addDownload('md5', dir);

    expect(song).toMatchObject({ id: 'md5', name: 'Song' });
    expect(
      JSON.parse(fs.readFileSync(path.join(dir, '.sightkick'), 'utf-8')),
    ).toEqual({ id: 'md5' });
    expect(catalog.list().songs).toEqual([song]);
  });

  it('refuses a song whose folder still exists, wherever it is', () => {
    catalog.addDownload('md5', writeSong('Renamed'));

    expect(catalog.canDownload('md5', path.join(library, 'Song'))).toBe(false);
  });

  it('refuses a destination that is already taken', () => {
    const dir = path.join(library, 'Song');

    fs.mkdirSync(dir);

    expect(catalog.canDownload('md5', dir)).toBe(false);
  });

  it.each([
    ['folder', ''],
    ['chart', 'notes.chart'],
  ])(
    'restores player data when a song without its %s is downloaded again',
    (_what, file) => {
      const dir = writeSong('Song');

      catalog.addDownload('md5', dir);
      catalog.setLike('md5', true);
      catalog.recordScore('md5', 'expert', GOOD_RUN);
      fs.rmSync(path.join(dir, file), { recursive: true });

      expect(catalog.canDownload('md5', dir)).toBe(true);
      expect(catalog.addDownload('md5', writeSong('Song'))).toMatchObject({
        liked: true,
        scoreData: { expert: GOOD_RUN },
      });
    },
  );

  describe('into the folder of another song that was deleted', () => {
    let dir: string;

    beforeEach(() => {
      dir = writeSong('Song');
      catalog.addDownload('old', dir);
      catalog.recordScore('old', 'expert', GOOD_RUN);
      fs.rmSync(dir, { recursive: true });
      catalog.addDownload('new', writeSong('Song'));
    });

    it('lists only the new song, without the other one’s player data', async () => {
      const listed = catalog.list().songs;

      expect(listed.map((s) => s.id)).toEqual(['new']);
      expect(listed[0].scoreData).toBeUndefined();

      await rescan();
      expect(catalog.list().songs).toEqual(listed);
    });

    it('still restores the other song when it is downloaded again', () => {
      const elsewhere = path.join(library, 'Elsewhere');

      expect(catalog.canDownload('old', dir)).toBe(false);
      expect(catalog.canDownload('old', elsewhere)).toBe(true);
      expect(
        catalog.addDownload('old', writeSong('Elsewhere')).scoreData,
      ).toEqual({ expert: GOOD_RUN });
    });

    it('still restores the other song when its folder turns up elsewhere', async () => {
      writeSong('Elsewhere', { idFile: 'old' });

      expect((await rescan()).Elsewhere).toMatchObject({
        id: 'old',
        scoreData: { expert: GOOD_RUN },
      });
      expect(songsByName().Song.id).toBe('new');
    });
  });

  it('rejects a folder that holds no song', () => {
    const dir = path.join(library, 'Empty');

    fs.mkdirSync(dir);

    expect(() => catalog.addDownload('md5', dir)).toThrow(
      'Failed to parse downloaded song',
    );
    expect(catalog.find('md5')).toBeUndefined();
  });
});

describe('saving an Edited Drum part', () => {
  beforeEach(() => {
    openCatalog({
      lastOpenedPath: library,
      songs: { a: { id: 'a', dir: writeSong('A'), name: 'A' } },
    });
  });

  const stored = () => catalog.find('a')?.editedDrumParts;

  it('stores the edits with their fingerprint, and returns the song', () => {
    const song = catalog.saveEditedDrumPart('a', 'expert', EXPERT_EDITS);

    expect(song.editedDrumParts).toEqual({ expert: EXPERT_EDITS });
    expect(stored()).toEqual({ expert: EXPERT_EDITS });
  });

  it('replaces the earlier edits of the difficulty', () => {
    const later = { fingerprint: FINGERPRINT, measures: { 0: [], 3: [KICK] } };

    catalog.saveEditedDrumPart('a', 'expert', EXPERT_EDITS);
    catalog.saveEditedDrumPart('a', 'expert', later);

    expect(stored()).toEqual({ expert: later });
  });

  it('keeps each difficulty apart', () => {
    const easy = { fingerprint: FINGERPRINT, measures: { 1: [] } };

    catalog.saveEditedDrumPart('a', 'expert', EXPERT_EDITS);
    catalog.saveEditedDrumPart('a', 'easy', easy);

    expect(stored()).toEqual({ expert: EXPERT_EDITS, easy });
  });

  it('drops a difficulty left with no edited Measures', () => {
    const none = { fingerprint: FINGERPRINT, measures: {} };

    catalog.saveEditedDrumPart('a', 'expert', EXPERT_EDITS);
    catalog.saveEditedDrumPart('a', 'easy', EXPERT_EDITS);
    catalog.saveEditedDrumPart('a', 'easy', none);

    expect(stored()).toEqual({ expert: EXPERT_EDITS });

    catalog.saveEditedDrumPart('a', 'expert', none);

    expect(stored()).toBeUndefined();
    expect(storedRecord('a')).not.toHaveProperty('editedDrumParts');
  });

  it('refuses to replace an Outdated Edited Drum part', () => {
    const newerChart = { ...FINGERPRINT, chartHash: 'def' };

    catalog.saveEditedDrumPart('a', 'expert', EXPERT_EDITS);

    expect(() =>
      catalog.saveEditedDrumPart('a', 'expert', {
        fingerprint: newerChart,
        measures: { 0: [] },
      }),
    ).toThrow('outdated');
    expect(stored()).toEqual({ expert: EXPERT_EDITS });

    const easy = { fingerprint: newerChart, measures: { 0: [] } };

    catalog.saveEditedDrumPart('a', 'easy', easy);

    expect(stored()).toEqual({ expert: EXPERT_EDITS, easy });
  });

  it('never writes the chart file', () => {
    const chart = path.join(library, 'A', 'notes.chart');
    const before = fs.readFileSync(chart, 'utf8');

    catalog.saveEditedDrumPart('a', 'expert', EXPERT_EDITS);

    expect(fs.readFileSync(chart, 'utf8')).toBe(before);
  });

  it('refuses an unknown song', () => {
    expect(() =>
      catalog.saveEditedDrumPart('nope', 'expert', EXPERT_EDITS),
    ).toThrow('Song "nope" not found');
  });

  it('keeps the edits through a rescan', async () => {
    catalog.saveEditedDrumPart('a', 'expert', EXPERT_EDITS);
    await rescan();

    expect(stored()).toEqual({ expert: EXPERT_EDITS });
  });
});

describe('an Outdated Edited Drum part', () => {
  /** A rescanned song with Expert edits made against its current fingerprint. */
  async function editedSong(ini = '') {
    const dir = writeSong('Song', { ini });
    const { id } = (await rescan()).Song;
    const part = {
      fingerprint: catalog.open(id).fingerprint,
      measures: { 0: [KICK] },
    };

    catalog.saveEditedDrumPart(id, 'expert', part);

    return { id, dir, part };
  }

  /** Saves edits made now, telling whether they replaced the stored ones. */
  function replacesEdits(id: string) {
    try {
      catalog.saveEditedDrumPart(id, 'expert', {
        fingerprint: catalog.open(id).fingerprint,
        measures: { 1: [KICK] },
      });

      return true;
    } catch {
      return false;
    }
  }

  it('is what the edits become when the Chart file changes', async () => {
    const { id, dir, part } = await editedSong();

    fs.appendFileSync(path.join(dir, 'notes.chart'), '\n');

    expect(catalog.open(id).fingerprint).not.toEqual(part.fingerprint);
    expect(replacesEdits(id)).toBe(false);
    expect(catalog.find(id)?.editedDrumParts).toEqual({ expert: part });
  });

  it.each([
    ['pro drums', 'pro_drums = True\n'],
    ['five-lane drums', 'five_lane_drums = True\n'],
  ])('is what the edits become when the %s flag changes', async (_, ini) => {
    const { id, dir, part } = await editedSong();

    // No rescan: opening the Song reads its Kit afresh.
    fs.appendFileSync(path.join(dir, 'song.ini'), ini);

    expect(catalog.open(id).fingerprint).not.toEqual(part.fingerprint);
    expect(replacesEdits(id)).toBe(false);
    expect(catalog.find(id)?.editedDrumParts).toEqual({ expert: part });
  });

  it("is not what the edits become when the Song's delay changes", async () => {
    const { id, dir, part } = await editedSong();

    fs.appendFileSync(path.join(dir, 'song.ini'), 'delay = 250\n');
    await rescan();

    expect(catalog.find(id)?.delaySeconds).toBe(0.25);
    expect(catalog.open(id).fingerprint).toEqual(part.fingerprint);
    expect(replacesEdits(id)).toBe(true);
  });

  it('can be discarded, leaving the other difficulties', async () => {
    const { id, dir, part } = await editedSong();

    catalog.saveEditedDrumPart(id, 'easy', part);
    fs.appendFileSync(path.join(dir, 'notes.chart'), '\n');

    const song = catalog.discardEditedDrumPart(id, 'expert');

    expect(song.editedDrumParts).toEqual({ easy: part });
    expect(catalog.find(id)?.editedDrumParts).toEqual({ easy: part });
    expect(replacesEdits(id)).toBe(true);
  });

  it('leaves no Edited Drum parts once the last is discarded', async () => {
    const { id } = await editedSong();

    catalog.discardEditedDrumPart(id, 'expert');

    expect(storedRecord(id)).not.toHaveProperty('editedDrumParts');
  });

  it('is named in the listed Song once the Chart file changes, with no rescan', async () => {
    const { dir } = await editedSong();

    expect(songsByName().Song).not.toHaveProperty('outdatedEditedDrumParts');

    fs.appendFileSync(path.join(dir, 'notes.chart'), '\n');

    expect(songsByName().Song.outdatedEditedDrumParts).toEqual(['expert']);
  });

  it('is named in every Song the Catalog returns', async () => {
    const { id, dir } = await editedSong();

    fs.appendFileSync(path.join(dir, 'notes.chart'), '\n');

    const easy = {
      fingerprint: catalog.open(id).fingerprint,
      measures: { 0: [KICK] },
    };

    expect(
      catalog.saveEditedDrumPart(id, 'easy', easy).outdatedEditedDrumParts,
    ).toEqual(['expert']);
    expect(
      catalog.recordScore(id, 'easy', GOOD_RUN, {
        kind: 'edited',
        fingerprint: easy.fingerprint,
      }).outdatedEditedDrumParts,
    ).toEqual(['expert']);
    expect(catalog.find(id)?.outdatedEditedDrumParts).toEqual(['expert']);
    expect(catalog.open(id).song.outdatedEditedDrumParts).toEqual(['expert']);
    expect(catalog.discardEditedDrumPart(id, 'expert')).not.toHaveProperty(
      'outdatedEditedDrumParts',
    );
  });

  it('is never stored', async () => {
    const { id, dir } = await editedSong();

    fs.appendFileSync(path.join(dir, 'notes.chart'), '\n');
    catalog.recordScore(id, 'expert', GOOD_RUN);

    expect(storedRecord(id)).not.toHaveProperty('outdatedEditedDrumParts');
  });

  it('refuses to discard for an unknown song', () => {
    expect(() => catalog.discardEditedDrumPart('nope', 'expert')).toThrow(
      'Song "nope" not found',
    );
  });
});

describe('liking a song', () => {
  it('ignores an unknown song', () => {
    catalog.setLike('nope', true);

    expect(catalog.find('nope')).toBeUndefined();
  });
});

describe('opening a song', () => {
  it('returns its details and chart file', async () => {
    writeSong('Song');

    const { Song } = await rescan();
    const opened = catalog.open(Song.id);

    expect(opened.song).toEqual(Song);
    expect(opened.fileData.toString()).toBe(chartWith('ExpertDrums'));
  });

  it('prefers notes.mid, even one added since the song was read', async () => {
    const dir = writeSong('Song');
    const { id } = (await rescan()).Song;

    fs.writeFileSync(path.join(dir, 'notes.mid'), 'MIDI');

    const opened = catalog.open(id);

    expect(opened.song.format).toBe('mid');
    expect(opened.fileData.toString()).toBe('MIDI');
  });

  it("fingerprints the chart file it returns and the song's Kit", async () => {
    const dir = writeSong('Song', { ini: 'pro_drums = True\n' });
    const { id } = (await rescan()).Song;

    fs.writeFileSync(path.join(dir, 'notes.mid'), 'MIDI');

    expect(catalog.open(id).fingerprint).toEqual({
      // printf 'MIDI' | sha256sum
      chartHash:
        '41a948f53667098cebf95c7176c340665c8430ad9dfd8228ad2a488342d68e32',
      proDrums: true,
      fiveLaneDrums: false,
    });
  });

  it('fails for an unknown song or a missing chart', async () => {
    const dir = writeSong('Song');
    const { id } = (await rescan()).Song;

    fs.rmSync(path.join(dir, 'notes.chart'));

    expect(() => catalog.open('nope')).toThrow('Song "nope" not found');
    expect(() => catalog.open(id)).toThrow('ENOENT');
  });
});

describe('folder data', () => {
  it('keeps crowd stems and skips preview tracks in any format', async () => {
    const dir = writeSong('Song');

    for (const file of [
      'drums.ogg',
      'song.mp3',
      'crowd.opus',
      'preview.ogg',
      'preview.opus',
      'preview.mp3',
    ]) {
      fs.writeFileSync(path.join(dir, file), '');
    }

    const { audio } = (await rescan()).Song;

    expect(audio.map((a) => a.name).sort()).toEqual(['crowd', 'drums', 'song']);
    expect(audio.map((a) => a.src)).toContain(
      toAssetUrl(path.join(dir, 'drums.ogg')),
    );
  });

  it('finds the album cover and the modified date', async () => {
    const dir = writeSong('Song');

    expect((await rescan()).Song.albumCover).toBeUndefined();

    fs.writeFileSync(path.join(dir, 'album.jpg'), '');

    const { Song } = await rescan();

    expect(Song.albumCover).toBe(toAssetUrl(path.join(dir, 'album.jpg')));
    expect(Song.updatedAt).toBe(fs.statSync(dir).mtime.toISOString());
  });

  it('follows song.ini, replacing what was stored before', async () => {
    const dir = writeSong('Song', {
      ini: 'charter = <color=#ff0000>M<color=#0000ff>r\n',
    });

    openCatalog({
      lastOpenedPath: library,
      songs: { a: { id: 'a', dir, charter: '<color=', liked: true } },
    });

    expect((await rescan()).Song).toMatchObject({
      id: 'a',
      charter: 'Mr',
      liked: true,
    });
  });

  it('does not let song.ini set the id, folder or player data', async () => {
    const dir = writeSong('Song', {
      ini: 'id = evil\ndir = /evil\nliked = true\nscoreData = 1\neditedDrumParts = 1\n',
    });
    const { Song } = await rescan();

    expect(storedRecord(Song.id).editedDrumParts).toBeUndefined();

    expect(Song.id).not.toBe('evil');
    expect(Song.dir).toBe(dir);
    expect(Song.liked).toBeUndefined();
    expect(Song.scoreData).toBeUndefined();
  });
});

describe('converting a stored song', () => {
  function found(extra: Partial<SongData>) {
    openCatalog({
      songs: {
        a: { id: 'a', dir: '/a', format: 'chart', audio: [], ...extra },
      },
    });

    return catalog.find('a')!;
  }

  it('converts delay milliseconds into seconds, defaulting to zero', () => {
    expect(found({ delay: '480' }).delaySeconds).toBe(0.48);
    expect(found({ delay: '-1000' }).delaySeconds).toBe(-1);
    expect(found({}).delaySeconds).toBe(0);
    expect(found({ delay: 'nope' }).delaySeconds).toBe(0);
  });

  it('turns the Clone Hero True/False strings into booleans', () => {
    expect(
      found({ five_lane_drums: 'True', pro_drums: 'False' }),
    ).toMatchObject({ fiveLaneDrums: true, proDrums: false });
  });

  it('clamps blank and negative drum ratings to zero', () => {
    expect(found({ diff_drums: '5' }).drumDifficulty).toBe(5);
    expect(found({ diff_drums: '' }).drumDifficulty).toBe(0);
    expect(found({ diff_drums: '-1' }).drumDifficulty).toBe(0);
  });

  it('normalizes a missing album cover to undefined', () => {
    expect(found({ albumCover: null }).albumCover).toBeUndefined();
    expect(found({ albumCover: 'cover.png' }).albumCover).toBe('cover.png');
  });
});
