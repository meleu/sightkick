import { createHash, randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { glob } from 'glob';
import { Difficulty } from 'scan-chart';
import { stripColorMarkup } from '../colorMarkup';
import { calculateAccuracy } from '../scoring';
import {
  DrumPartFingerprint,
  EditedDrumPart,
  EditedDrumParts,
  FolderData,
  IpcScanProgressResponse,
  PLAYER_DATA_KEYS,
  PlayedDrumPart,
  PlayerData,
  sameFingerprint,
  ScoreData,
  Song,
  SongData,
  StorageSchema,
} from '../types';
import {
  chartPath,
  findChartFormat,
  folderModifiedAt,
  isSameFolder,
  isSongFolder,
  readKitFlags,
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
    editedDrumParts: stored.editedDrumParts,
  };
}

/** Builds a song's record from its folder, keeping all its Player data. */
function toRecord(
  id: string,
  folder: FolderData,
  playerData: PlayerData = {},
): SongData {
  const kept = PLAYER_DATA_KEYS.filter((key) => playerData[key] !== undefined);

  return {
    ...folder,
    id,
    ...Object.fromEntries(kept.map((key) => [key, playerData[key]])),
  };
}

/** What an Edited Drum part of `song` made from `fileData` is written against. */
function fingerprintOf(fileData: Buffer, song: Song): DrumPartFingerprint {
  return {
    chartHash: createHash('sha256')
      .update(new Uint8Array(fileData))
      .digest('hex'),
    proDrums: song.proDrums,
    fiveLaneDrums: song.fiveLaneDrums,
  };
}

/**
 * The Song as it is now on disk: its chart file, its Kit read afresh, and the
 * fingerprint an Edited Drum part made now would carry.
 */
function readCurrent(record: SongData): {
  song: Song;
  fileData: Buffer;
  fingerprint: DrumPartFingerprint;
} {
  const format = findChartFormat(record.dir) ?? record.format;
  const song = toSong({ ...record, ...readKitFlags(record.dir), format });
  const fileData = fs.readFileSync(chartPath(record.dir, format));

  return { song, fileData, fingerprint: fingerprintOf(fileData, song) };
}

/** `song` naming the difficulties of `parts` not made against `current`. */
function withOutdated(
  song: Song,
  parts: EditedDrumParts | undefined,
  current: DrumPartFingerprint | undefined,
): Song {
  const outdated = Object.entries(parts ?? {})
    .filter(
      ([, part]) =>
        !current || !part || !sameFingerprint(part.fingerprint, current),
    )
    .map(([difficulty]) => difficulty as Difficulty);

  return outdated.length > 0
    ? { ...song, outdatedEditedDrumParts: outdated }
    : song;
}

/** The fingerprint `record`'s Drum parts have now, if its chart can be read. */
function readFingerprint(record: SongData): DrumPartFingerprint | undefined {
  try {
    return readCurrent(record).fingerprint;
  } catch {
    return undefined;
  }
}

/**
 * The Song for a stored record, naming its Outdated Edited Drum parts. Only a
 * Song with edits costs a chart read, to tell which of them are outdated; when
 * the chart can't be read, none fit.
 */
function readStoredSong(record: SongData): Song {
  const song = toSong(record);

  return record.editedDrumParts
    ? withOutdated(song, record.editedDrumParts, readFingerprint(record))
    : song;
}

/**
 * The edits with `difficulty`'s replaced, or `undefined` when none are left.
 * Throws rather than replace an Outdated Edited Drum part, which only the
 * drummer may discard.
 */
function withEditedDrumPart(
  parts: EditedDrumParts | undefined,
  difficulty: Difficulty,
  part: EditedDrumPart,
): EditedDrumParts | undefined {
  const { [difficulty]: replaced, ...others } = parts ?? {};

  if (replaced && !sameFingerprint(replaced.fingerprint, part.fingerprint)) {
    throw new Error(
      `The ${difficulty} Edited Drum part is outdated, so it can't be replaced`,
    );
  }

  // A change to the Notes always clears the Edited High score.
  const { highScore: _cleared, ...edits } = part;
  const next: EditedDrumParts =
    Object.keys(edits.measures).length > 0
      ? { ...others, [difficulty]: edits }
      : others;

  return Object.keys(next).length > 0 ? next : undefined;
}

/** Whether `score` beats `best`. A tie keeps the earlier score. */
function beats(score: ScoreData, best: ScoreData | undefined): boolean {
  return (
    (score.hitNotes ?? 0) > 0 &&
    (!best || calculateAccuracy(score) > calculateAccuracy(best))
  );
}

function withScore(
  scoreData: PlayerData['scoreData'],
  difficulty: Difficulty,
  score: ScoreData,
): PlayerData['scoreData'] {
  return beats(score, scoreData?.[difficulty])
    ? { ...scoreData, [difficulty]: score }
    : scoreData;
}

/**
 * The edits with `difficulty`'s Edited High score raised to `score` if it is
 * better. Throws unless the stored part is the one played, so an Edited run
 * never counts for the Original Drum part.
 */
function withEditedScore(
  parts: EditedDrumParts | undefined,
  difficulty: Difficulty,
  score: ScoreData,
  played: DrumPartFingerprint,
): EditedDrumParts | undefined {
  const part = parts?.[difficulty];

  if (!part || !sameFingerprint(part.fingerprint, played)) {
    throw new Error(
      `The ${difficulty} Edited Drum part played is no longer stored, so its score can't be saved`,
    );
  }

  return beats(score, part.highScore)
    ? { ...parts, [difficulty]: { ...part, highScore: score } }
    : parts;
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

    const songs = [...this.byDir(this.readSongs()).values()]
      .filter(({ dir }) => isUnderDirectory(dir, library) && isSongFolder(dir))
      .map(readStoredSong);

    return { library, songs };
  }

  find(id: string): Song | undefined {
    const record = this.readSongs()[id];

    return record && readStoredSong(record);
  }

  /**
   * The song with its chart file, and the fingerprint an Edited Drum part made
   * now would carry.
   */
  open(id: string): {
    song: Song;
    fileData: Buffer;
    fingerprint: DrumPartFingerprint;
  } {
    const record = this.require(this.readSongs(), id);
    // The chart and Kit are read afresh, so edits made for an earlier one are
    // Outdated before any rescan.
    const { song, fileData, fingerprint } = readCurrent(record);

    return {
      song: withOutdated(song, record.editedDrumParts, fingerprint),
      fileData,
      fingerprint,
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

  /**
   * Whether the song can be downloaded as `dir`. The remains of a deleted song
   * may still be there.
   */
  canDownload(id: string, dir: string): boolean {
    const songs = this.readSongs();
    const byDir = this.byDir(songs);

    if (isSongFolder(dir) || this.hasFolder(songs[id], byDir)) {
      return false;
    }

    // What is left of a known song's folder counts as missing, but a folder
    // the Catalog knows nothing about is taken.
    return !fs.existsSync(dir) || byDir.has(dir);
  }

  /** Adds a freshly downloaded folder, recovering the song's player data. */
  addDownload(id: string, dir: string): Song {
    if (!isSongFolder(dir)) {
      throw new Error('Failed to parse downloaded song');
    }

    writeSongIdFile(dir, id);

    const folder = readSongFolder(dir)!;
    const songs = this.readSongs();

    songs[id] = toRecord(id, folder, songs[id]);
    this.writeSongs(songs);

    return readStoredSong(songs[id]);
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

    return readStoredSong(songs[id]);
  }

  setLike(id: string, liked: boolean): void {
    const songs = this.readSongs();

    if (songs[id]) {
      songs[id] = { ...songs[id], liked };
      this.writeSongs(songs);
    }
  }

  /**
   * Records a finished run, keeping the best score for the difficulty. A run
   * on an Edited Drum part counts only for that part's own High score.
   */
  recordScore(
    id: string,
    difficulty: Difficulty,
    score: ScoreData,
    drumPart: PlayedDrumPart = { kind: 'original' },
  ): Song {
    const songs = this.readSongs();
    const record = this.require(songs, id);
    const recorded: SongData =
      drumPart.kind === 'edited'
        ? {
            ...record,
            editedDrumParts: withEditedScore(
              record.editedDrumParts,
              difficulty,
              score,
              drumPart.fingerprint,
            ),
          }
        : {
            ...record,
            scoreData: withScore(record.scoreData, difficulty, score),
          };

    if (
      recorded.editedDrumParts !== record.editedDrumParts ||
      recorded.scoreData !== record.scoreData
    ) {
      songs[id] = recorded;
      this.writeSongs(songs);
    }

    return readStoredSong(songs[id]);
  }

  /**
   * Stores every edit of one difficulty, replacing its earlier ones unless
   * they are an Outdated Edited Drum part. Edits with no Measures leave the
   * difficulty unedited. The chart is never written.
   */
  saveEditedDrumPart(
    id: string,
    difficulty: Difficulty,
    part: EditedDrumPart,
  ): Song {
    const songs = this.readSongs();
    const { editedDrumParts, ...record } = this.require(songs, id);
    const next = withEditedDrumPart(editedDrumParts, difficulty, part);

    songs[id] = next ? { ...record, editedDrumParts: next } : record;
    this.writeSongs(songs);

    return readStoredSong(songs[id]);
  }

  /**
   * Deletes every edit of one difficulty, even an Outdated Edited Drum part.
   * Only the drummer asks for this.
   */
  discardEditedDrumPart(id: string, difficulty: Difficulty): Song {
    const songs = this.readSongs();
    const { editedDrumParts, ...record } = this.require(songs, id);
    const { [difficulty]: _discarded, ...others } = editedDrumParts ?? {};

    songs[id] =
      Object.keys(others).length > 0
        ? { ...record, editedDrumParts: others }
        : record;
    this.writeSongs(songs);

    return readStoredSong(songs[id]);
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

    const unmatched = folders.filter(({ dir }) => !byDir.has(dir));

    for (const folder of unmatched) {
      const claimedId = readSongIdFile(folder.dir);
      const owner = claimedId ? songs[claimedId] : undefined;
      // If the owner's folder is still there, this one is a copy of it, unless
      // both paths lead to the same folder.
      const isCopy =
        owner !== undefined &&
        this.hasFolder(owner, byDir) &&
        !isSameFolder(owner.dir, folder.dir);
      const id = claimedId && !isCopy ? claimedId : randomUUID();

      songs[id] = toRecord(id, folder, isCopy ? undefined : owner);
      byDir.set(folder.dir, songs[id]);
    }

    this.writeSongs(songs);
  }

  private require(songs: StoredSongs, id: string): SongData {
    if (!songs[id]) {
      throw new Error(`Song "${id}" not found`);
    }

    return songs[id];
  }

  /**
   * The record each folder belongs to. A download can land where a deleted song
   * used to be, leaving two records with one folder; its id file then decides.
   */
  private byDir(songs: StoredSongs): Map<string, SongData> {
    const byDir = new Map<string, SongData>();

    for (const song of Object.values(songs)) {
      const other = byDir.get(song.dir);

      if (!other || readSongIdFile(song.dir) !== other.id) {
        byDir.set(song.dir, song);
      }
    }

    return byDir;
  }

  /** Whether the song's folder is there, and not taken by another song. */
  private hasFolder(
    record: SongData | undefined,
    byDir: Map<string, SongData>,
  ): boolean {
    return (
      record !== undefined &&
      byDir.get(record.dir)?.id === record.id &&
      isSongFolder(record.dir)
    );
  }

  private readSongs(): StoredSongs {
    return (this.store.get(SONGS_KEY) as StoredSongs | undefined) ?? {};
  }

  private writeSongs(songs: StoredSongs): void {
    this.store.set(SONGS_KEY, songs);
  }
}
