import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { glob } from 'glob';
import { Difficulty } from 'scan-chart';
import { stripColorMarkup } from '../colorMarkup';
import { calculateAccuracy } from '../scoring';
import {
  FolderData,
  IpcScanProgressResponse,
  PlayerData,
  ScoreData,
  Song,
  SongData,
  StorageSchema,
} from '../types';
import {
  chartPath,
  findChartFormat,
  folderModifiedAt,
  isSongFolder,
  readSongFolder,
  readSongIdFile,
  writeSongIdFile,
} from './songFolder';
import { chartGlobPattern, isUnderDirectory } from './util';

const SONGS_KEY = 'songs';
const LIBRARY_KEY = 'lastOpenedPath';

type StoredSongs = StorageSchema['songs'];

export interface CatalogStore {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function toSong(stored: SongData): Song {
  const rating = parseInt(stored.diff_drums ?? '', 10);

  return {
    id: stored.id,
    dir: stored.dir,
    albumCover: stored.albumCover ?? undefined,
    name: stripColorMarkup(stored.name ?? ''),
    artist: stripColorMarkup(stored.artist ?? ''),
    album: stripColorMarkup(stored.album ?? ''),
    charter: stripColorMarkup(stored.charter ?? ''),
    genre: stored.genre ?? '',
    year: stored.year ?? '',
    fiveLaneDrums: stored.five_lane_drums === 'True',
    proDrums: stored.pro_drums === 'True',
    delaySeconds: (Number(stored.delay) || 0) / 1000,
    drumDifficulty: Number.isNaN(rating) || rating < 0 ? 0 : rating,
    format: stored.format,
    audio: stored.audio,
    drumDifficulties: stored.drumDifficulties,
    liked: stored.liked,
    updatedAt: stored.updatedAt,
    scoreData: stored.scoreData,
  };
}

function toRecord(
  id: string,
  folder: FolderData,
  { liked, scoreData }: PlayerData = {},
): SongData {
  return {
    ...folder,
    id,
    ...(liked !== undefined ? { liked } : {}),
    ...(scoreData !== undefined ? { scoreData } : {}),
  };
}

function withScore(
  scoreData: PlayerData['scoreData'],
  difficulty: Difficulty,
  score: ScoreData,
): PlayerData['scoreData'] {
  const best = scoreData?.[difficulty];
  const isBetter =
    (score.hitNotes ?? 0) > 0 &&
    (!best || calculateAccuracy(score) > calculateAccuracy(best));

  return isBetter ? { ...scoreData, [difficulty]: score } : scoreData;
}

function combinePlayerData(a?: PlayerData, b?: PlayerData): PlayerData {
  const scores = Object.entries(b?.scoreData ?? {}) as [
    Difficulty,
    ScoreData,
  ][];

  return {
    liked: a?.liked || b?.liked,
    scoreData: scores.reduce(
      (acc, [difficulty, score]) => withScore(acc, difficulty, score),
      a?.scoreData,
    ),
  };
}

/**
 * Owns every stored song and the selected Library folder. Nothing else may
 * read or write them.
 *
 * Callers that change a song's files do so on disk first, then ask the Catalog
 * to re-read the folder. Every save reads the stored songs and writes them back
 * without yielding, so player data saved in the meantime is never lost.
 */
export class SongCatalog {
  private selectedLibrary: string | undefined;

  constructor(private readonly store: CatalogStore) {
    this.selectedLibrary = store.get(LIBRARY_KEY) as string | undefined;
  }

  get library(): string | undefined {
    return this.selectedLibrary;
  }

  selectLibrary(dir: string): void {
    this.selectedLibrary = dir;
    this.store.set(LIBRARY_KEY, dir);
  }

  /** The Library's songs, without those whose folder is missing. */
  list(): { library: string | null; songs: Song[] } {
    const { library } = this;

    if (!library || !fs.existsSync(library)) {
      return { library: null, songs: [] };
    }

    const songs = Object.values(this.readSongs())
      .filter(({ dir }) => isUnderDirectory(dir, library) && isSongFolder(dir))
      .map(toSong);

    return { library, songs };
  }

  find(id: string): Song | undefined {
    const record = this.readSongs()[id];

    return record && toSong(record);
  }

  open(id: string): { song: Song; fileData: Buffer } {
    const record = this.require(this.readSongs(), id);
    const format = findChartFormat(record.dir) ?? record.format;

    return {
      song: toSong({ ...record, format }),
      fileData: fs.readFileSync(chartPath(record.dir, format)),
    };
  }

  /**
   * Re-reads every song folder in the Library. Records it finds no folder for
   * are left as they are.
   */
  async rescan(
    onProgress: (progress: IpcScanProgressResponse) => void,
  ): Promise<void> {
    const { library } = this;

    if (!library) {
      throw new Error('No library folder selected');
    }

    if (!fs.existsSync(library)) {
      throw new Error(`Library folder "${library}" not found`);
    }

    const knownByDir = this.byDir(this.readSongs());
    const charts = await glob(chartGlobPattern(library));
    const dirs = [
      ...new Set(charts.map((file) => path.dirname(path.normalize(file)))),
    ].sort();
    const total = dirs.length;
    const step = Math.max(1, Math.floor(total / 100));
    const folders: FolderData[] = [];

    onProgress({ current: 0, total });

    for (let i = 0; i < total; i += 1) {
      const folder = readSongFolder(dirs[i], knownByDir.get(dirs[i]));

      if (folder) {
        folders.push(folder);
      }

      if (i % step === 0 || i === total - 1) {
        onProgress({ current: i + 1, total });
        await new Promise((resolve) => {
          setImmediate(resolve);
        });
      }
    }

    this.saveScanned(folders);
  }

  /** Whether the song can be downloaded into `dir`. */
  canDownload(id: string, dir: string): boolean {
    const songs = this.readSongs();

    if (isSongFolder(dir) || (songs[id] && isSongFolder(songs[id].dir))) {
      return false;
    }

    // What is left of a known song's folder may be overwritten, but a folder
    // the Catalog knows nothing about may not.
    return !fs.existsSync(dir) || this.byDir(songs).has(dir);
  }

  /** Adds a freshly downloaded folder, recovering the song's player data. */
  addDownload(id: string, dir: string): Song {
    if (!isSongFolder(dir)) {
      throw new Error('Failed to parse downloaded song');
    }

    writeSongIdFile(dir, id);

    const folder = readSongFolder(dir)!;
    const songs = this.readSongs();
    const previous = this.byDir(songs).get(dir);

    // The folder may have been scanned under another id before it was deleted.
    if (previous && previous.id !== id) {
      delete songs[previous.id];
    }

    songs[id] = toRecord(id, folder, combinePlayerData(songs[id], previous));
    this.writeSongs(songs);

    return toSong(songs[id]);
  }

  /** Re-reads one song after its files changed. */
  refresh(id: string): Song {
    const songs = this.readSongs();
    const record = this.require(songs, id);
    const folder = readSongFolder(record.dir, record);

    if (!folder) {
      throw new Error(`No song found in "${record.dir}"`);
    }

    songs[id] = toRecord(id, folder, record);
    this.writeSongs(songs);

    return toSong(songs[id]);
  }

  setLike(id: string, liked: boolean): void {
    const songs = this.readSongs();

    if (songs[id]) {
      songs[id] = { ...songs[id], liked };
      this.writeSongs(songs);
    }
  }

  /** Records a finished run, keeping the best score for the difficulty. */
  recordScore(id: string, difficulty: Difficulty, score: ScoreData): Song {
    const songs = this.readSongs();
    const record = this.require(songs, id);
    const scoreData = withScore(record.scoreData, difficulty, score);

    if (scoreData !== record.scoreData) {
      songs[id] = { ...record, scoreData };
      this.writeSongs(songs);
    }

    return toSong(songs[id]);
  }

  private saveScanned(scanned: FolderData[]): void {
    const songs = this.readSongs();
    const byDir = this.byDir(songs);
    // A folder that changed after it was scanned, e.g. by a split, is stale.
    const folders = scanned
      .map((folder) =>
        folder.updatedAt === folderModifiedAt(folder.dir)
          ? folder
          : readSongFolder(folder.dir, byDir.get(folder.dir)),
      )
      .filter((folder) => folder !== undefined);

    for (const folder of folders) {
      const record = byDir.get(folder.dir);

      if (record) {
        songs[record.id] = toRecord(record.id, folder, record);
      }
    }

    for (const folder of folders.filter(({ dir }) => !byDir.has(dir))) {
      const claimedId = readSongIdFile(folder.dir);
      const owner = claimedId ? songs[claimedId] : undefined;
      // If the owner's folder is still there, this one is a copy of it.
      const isCopy = owner !== undefined && isSongFolder(owner.dir);
      const id = claimedId && !isCopy ? claimedId : randomUUID();

      songs[id] = toRecord(id, folder, isCopy ? undefined : owner);
    }

    this.writeSongs(songs);
  }

  private require(songs: StoredSongs, id: string): SongData {
    if (!songs[id]) {
      throw new Error(`Song "${id}" not found`);
    }

    return songs[id];
  }

  private byDir(songs: StoredSongs): Map<string, SongData> {
    return new Map(Object.values(songs).map((song) => [song.dir, song]));
  }

  private readSongs(): StoredSongs {
    return (this.store.get(SONGS_KEY) as StoredSongs | undefined) ?? {};
  }

  private writeSongs(songs: StoredSongs): void {
    this.store.set(SONGS_KEY, songs);
  }
}
