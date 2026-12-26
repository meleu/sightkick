import ini from 'ini';
import { Difficulty, parseChartFile } from 'scan-chart';
import { stripColorMarkup } from './colorMarkup';
import { ALL_DIFFICULTIES } from './constants';
import { AudioData, FolderData, PLAYER_DATA_KEYS, SongData } from './types';

export const SONG_INI = 'song.ini';

const ALBUM_COVERS = ['album.png', 'album.jpg', 'album.jpeg'];
const AUDIO_EXTENSIONS = ['.ogg', '.opus', '.mp3'];

/**
 * One Song's files, however a version of the app stores them. It is synchronous
 * so that the Catalog can save without yielding: storage that can only be read
 * asynchronously has to be read beforehand.
 */
export interface SongFiles {
  has(name: string): boolean;
  /** Throws if the file can't be read. */
  read(name: string): Uint8Array;
  names(): string[];
  /** What a Song's record holds to find an audio file or album cover again. */
  link(name: string): string;
}

/** What a Song's files say about it, whichever way they are stored. */
export type SongDetails = Omit<
  FolderData,
  'dir' | 'chartModifiedAt' | 'updatedAt'
>;

type KitFlags = Pick<SongData, 'pro_drums' | 'five_lane_drums'>;

/** A song.ini may hold any key, but not these: they aren't for it to say. */
const RESERVED_SONG_INI_KEYS = [
  'id',
  'dir',
  'chartModifiedAt',
  'updatedAt',
  ...PLAYER_DATA_KEYS,
];

export function chartFileName(format: SongData['format']): string {
  return format === 'mid' ? 'notes.mid' : 'notes.chart';
}

/** The chart a Song is played from: `notes.mid` wins over `notes.chart`. */
export function findChartFormat(
  files: SongFiles,
): SongData['format'] | undefined {
  return (['mid', 'chart'] as const).find((format) =>
    files.has(chartFileName(format)),
  );
}

/** Without a chart or without `song.ini`, a Song counts as missing. */
export function hasSong(files: SongFiles): boolean {
  return files.has(SONG_INI) && findChartFormat(files) !== undefined;
}

/** The `[song]` section of song.ini, or all of it if unsectioned. */
function readSongIni(files: SongFiles) {
  // A byte order mark is kept, as Node does when it decodes a file.
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(
    files.read(SONG_INI),
  );
  const info = ini.parse(stripColorMarkup(text));

  return { ...(info.song ?? info.Song ?? info) };
}

/**
 * The Kit flags song.ini sets now, or `undefined` if it can't be read. The Drum
 * parts are read with them.
 */
export function readKitFlags(files: SongFiles): KitFlags | undefined {
  try {
    const { pro_drums, five_lane_drums } = readSongIni(files);

    return { pro_drums, five_lane_drums };
  } catch {
    return undefined;
  }
}

/** The Kit flags as a chart is read with them: only an exact `True` sets one. */
export function parseKitFlags(flags: KitFlags): {
  proDrums: boolean;
  fiveLaneDrums: boolean;
} {
  return {
    proDrums: flags.pro_drums === 'True',
    fiveLaneDrums: flags.five_lane_drums === 'True',
  };
}

function readChart(
  files: SongFiles,
  format: SongData['format'],
): Uint8Array | undefined {
  try {
    return files.read(chartFileName(format));
  } catch {
    return undefined;
  }
}

function parseDrumDifficulties(
  chartData: Uint8Array,
  format: SongData['format'],
  kitFlags: KitFlags,
): Difficulty[] {
  const { proDrums, fiveLaneDrums } = parseKitFlags(kitFlags);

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

function findAudio(files: SongFiles): AudioData[] {
  return files.names().flatMap((file) => {
    const extension = AUDIO_EXTENSIONS.find((ext) => file.endsWith(ext));
    const name = extension && file.slice(0, -extension.length);

    return name && name !== 'preview' ? [{ src: files.link(file), name }] : [];
  });
}

/**
 * Reads a Song's details from its files, or returns undefined if it counts as
 * missing. `knownDifficulties` saves reading the chart when it is unchanged.
 * `drumDifficulties` is undefined if the chart can't be read.
 */
export function readSongDetails(
  files: SongFiles,
  knownDifficulties?: Difficulty[],
): SongDetails | undefined {
  const format = findChartFormat(files);

  if (!format || !hasSong(files)) {
    return undefined;
  }

  const meta = readSongIni(files);

  RESERVED_SONG_INI_KEYS.forEach((key) => delete meta[key]);

  const albumCover = ALBUM_COVERS.find((name) => files.has(name));
  const chartData = knownDifficulties ? undefined : readChart(files, format);

  return {
    ...meta,
    albumCover: albumCover ? files.link(albumCover) : null,
    format,
    audio: findAudio(files),
    drumDifficulties:
      knownDifficulties ??
      (chartData && parseDrumDifficulties(chartData, format, meta)),
  };
}
