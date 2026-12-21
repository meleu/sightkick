import path from 'path';
import fs from 'fs';
import ini from 'ini';
import { Difficulty, parseChartFile } from 'scan-chart';
import { AudioData, FolderData, PLAYER_DATA_KEYS, SongData } from '../types';
import { ALL_DIFFICULTIES } from '../constants';
import { stripColorMarkup } from '../colorMarkup';
import { toAssetUrl } from './util';

const SONG_ID_FILE = '.sightkick';
const SONG_INI = 'song.ini';
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg'];
const AUDIO_EXTENSIONS = ['.ogg', '.opus', '.mp3'];

export function writeSongIdFile(dir: string, id: string): void {
  fs.writeFileSync(path.join(dir, SONG_ID_FILE), JSON.stringify({ id }));
}

export function readSongIdFile(dir: string): string | undefined {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(dir, SONG_ID_FILE), 'utf-8'),
    );

    return typeof parsed.id === 'string' ? parsed.id : undefined;
  } catch {
    return undefined;
  }
}

export function chartPath(dir: string, format: SongData['format']): string {
  return path.join(dir, format === 'mid' ? 'notes.mid' : 'notes.chart');
}

/** The chart a folder is played from: `notes.mid` wins over `notes.chart`. */
export function findChartFormat(dir: string): SongData['format'] | undefined {
  return (['mid', 'chart'] as const).find((format) =>
    fs.existsSync(chartPath(dir, format)),
  );
}

/** A folder without a chart or without `song.ini` counts as missing. */
export function isSongFolder(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, SONG_INI)) &&
    findChartFormat(dir) !== undefined
  );
}

/** Whether two existing paths lead to one folder, e.g. through a symlink. */
export function isSameFolder(a: string, b: string): boolean {
  return fs.realpathSync.native(a) === fs.realpathSync.native(b);
}

export function folderModifiedAt(dir: string): string | undefined {
  return fs.statSync(dir, { throwIfNoEntry: false })?.mtime.toISOString();
}

function readChart(file: string): Uint8Array | undefined {
  try {
    return new Uint8Array(fs.readFileSync(file));
  } catch {
    return undefined;
  }
}

function parseDrumDifficulties(
  chartData: Uint8Array,
  format: SongData['format'],
  proDrums: boolean,
  fiveLaneDrums: boolean,
): Difficulty[] {
  try {
    const chart = parseChartFile(chartData, format, {
      pro_drums: proDrums,
      five_lane_drums: fiveLaneDrums,
    });
    const present = new Set(
      chart.trackData
        .filter((t) => t.instrument === 'drums')
        .map((t) => t.difficulty),
    );

    return ALL_DIFFICULTIES.filter((d) => present.has(d));
  } catch {
    return [];
  }
}

/** The `[song]` section of a folder's song.ini, or all of it if unsectioned. */
function readSongIni(dir: string) {
  const info = ini.parse(
    stripColorMarkup(fs.readFileSync(path.join(dir, SONG_INI), 'utf-8')),
  );

  return { ...(info.song ?? info.Song ?? info) };
}

/**
 * The Kit flags a folder's song.ini sets now, or `undefined` without one. The
 * Drum parts are read with them.
 */
export function readKitFlags(
  dir: string,
): Pick<SongData, 'pro_drums' | 'five_lane_drums'> | undefined {
  try {
    const { pro_drums, five_lane_drums } = readSongIni(dir);

    return { pro_drums, five_lane_drums };
  } catch {
    return undefined;
  }
}

/** A song.ini may hold any key, but not these: they aren't the folder's. */
const RESERVED_SONG_INI_KEYS = ['id', ...PLAYER_DATA_KEYS];

/**
 * Reads a song's folder data from its files, or returns undefined if the folder
 * counts as missing. The drum difficulties of `known`, the folder's current
 * record, are reused while the chart is unchanged.
 */
export function readSongFolder(
  dir: string,
  known?: SongData,
): FolderData | undefined {
  const format = findChartFormat(dir);

  if (!format || !isSongFolder(dir)) {
    return undefined;
  }

  const meta = readSongIni(dir);

  RESERVED_SONG_INI_KEYS.forEach((key) => delete meta[key]);

  const albumCoverPath = IMAGE_EXTENSIONS.map((ext) =>
    path.join(dir, `album.${ext}`),
  ).find((p) => fs.existsSync(p));
  const chartFile = chartPath(dir, format);
  const chartModifiedAt = fs.statSync(chartFile).mtime.toISOString();
  const isChartUnchanged =
    known?.format === format && known.chartModifiedAt === chartModifiedAt;
  const knownDifficulties = isChartUnchanged
    ? known.drumDifficulties
    : undefined;
  const chartData = knownDifficulties ? undefined : readChart(chartFile);
  const drumDifficulties =
    knownDifficulties ??
    (chartData
      ? parseDrumDifficulties(
          chartData,
          format,
          meta.pro_drums === 'True',
          meta.five_lane_drums === 'True',
        )
      : []);
  const audio: AudioData[] = fs
    .readdirSync(dir)
    .filter(
      (f) =>
        AUDIO_EXTENSIONS.includes(path.extname(f)) &&
        path.parse(f).name !== 'preview',
    )
    .map((f) => ({
      src: toAssetUrl(path.join(dir, f)),
      name: path.parse(f).name,
    }));

  return {
    ...meta,
    dir,
    albumCover: albumCoverPath ? toAssetUrl(albumCoverPath) : null,
    format,
    audio,
    drumDifficulties,
    // Without a date, a chart that couldn't be read is tried again next time.
    chartModifiedAt:
      knownDifficulties || chartData ? chartModifiedAt : undefined,
    updatedAt: folderModifiedAt(dir),
  };
}
