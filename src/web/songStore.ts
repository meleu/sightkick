import { Difficulty } from 'scan-chart';
import {
  countReplacedDrumParts,
  PlayerDataFile,
  toPlayerDataFile,
  withImported,
} from '../playerDataFile';
import {
  chartFileName,
  readSongDetails,
  SONG_INI,
  SongFiles,
} from '../songFiles';
import {
  OpenedSong,
  openStoredSong,
  readStoredSong,
  toRecord,
  withEditedDrumPart,
  withoutEditedDrumPart,
} from '../storedSong';
import { EditedDrumPart, FolderData, PlayerData, Song } from '../types';

const DATABASE = 'sightkick';
/** One entry per downloaded Song: the Library. */
const SONGS = 'songs';
/** Song files, by Song id and file name. */
const FILES = 'files';
/** `StoredPlayerData` by Song id. It never goes when a download does. */
const PLAYER_DATA = 'player-data';

/** The files of a downloaded Song, by name. */
export type UnpackedFiles = Map<string, Uint8Array<ArrayBuffer>>;

type StoredFolderData = FolderData & { id: string };

/**
 * Once a Song's download is removed, or its Player data imported, its name and
 * artist are kept here, to say whose Player data it is. While it is in the
 * Library, its Folder data is right.
 */
type StoredPlayerData = PlayerData & Pick<FolderData, 'name' | 'artist'>;

/** The downloaded files aren't a Song that SightKick can open. */
export class UnreadableSongError extends Error {}

function resultOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Resolves once everything the transaction wrote is stored. */
function completed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, 1);

  request.onupgradeneeded = () => {
    request.result.createObjectStore(SONGS, { keyPath: 'id' });
    request.result.createObjectStore(FILES);
    request.result.createObjectStore(PLAYER_DATA);
  };

  return resultOf(request);
}

/** A Song's record holds these links, which `readFile` finds the files by. */
function toLink(id: string, name: string): string {
  return `${id}/${name}`;
}

function fromLink(link: string): [id: string, name: string] {
  const slash = link.indexOf('/');

  return [link.slice(0, slash), link.slice(slash + 1)];
}

function unpackedFiles(id: string, files: UnpackedFiles): SongFiles {
  return {
    has: (name) => files.has(name),
    read: (name) => {
      const data = files.get(name);

      if (!data) {
        throw new Error(`No file "${name}"`);
      }

      return data;
    },
    names: () => [...files.keys()],
    link: (name) => toLink(id, name),
  };
}

/**
 * The files that say what a Song's Drum parts are: its chart and `song.ini`.
 * The transaction is only used before this first yields.
 */
async function readChartFiles(
  transaction: IDBTransaction,
  id: string,
): Promise<UnpackedFiles> {
  const store = transaction.objectStore(FILES);
  const files: UnpackedFiles = new Map();

  await Promise.all(
    [chartFileName('mid'), chartFileName('chart'), SONG_INI].map(
      async (name) => {
        const blob = await resultOf<Blob | undefined>(store.get([id, name]));

        if (blob) {
          files.set(name, new Uint8Array(await blob.arrayBuffer()));
        }
      },
    ),
  );

  return files;
}

/** The Song as the Library lists it. The transaction must cover `FILES`. */
async function toSong(
  transaction: IDBTransaction,
  folderData: StoredFolderData,
  playerData?: PlayerData,
): Promise<Song> {
  const { id } = folderData;
  // Only a Song with edits needs its files, to tell which are outdated. If they
  // can't be read none fit, and the rest of the Library is still listed.
  const files: UnpackedFiles = playerData?.editedDrumParts
    ? await readChartFiles(transaction, id).catch(() => new Map())
    : new Map();

  return readStoredSong(
    toRecord(id, folderData, playerData),
    unpackedFiles(id, files),
  );
}

/** A Song's Folder data, if it is in the Library, and its Player data. */
function readRecord(transaction: IDBTransaction, id: string) {
  return Promise.all([
    resultOf<StoredFolderData | undefined>(
      transaction.objectStore(SONGS).get(id),
    ),
    resultOf<PlayerData | undefined>(
      transaction.objectStore(PLAYER_DATA).get(id),
    ),
  ]);
}

/** The Folder data of the whole Library, and all the Player data by Song id. */
async function readAllRecords(transaction: IDBTransaction) {
  const store = transaction.objectStore(PLAYER_DATA);
  const [allFolderData, ids, values] = await Promise.all([
    resultOf<StoredFolderData[]>(transaction.objectStore(SONGS).getAll()),
    resultOf(store.getAllKeys()),
    resultOf<StoredPlayerData[]>(store.getAll()),
  ]);

  return {
    allFolderData,
    allPlayerData: new Map(ids.map((id, i) => [String(id), values[i]])),
  };
}

/** The browser version's Library and Player data, in the browser's storage. */
export class SongStore {
  private database: Promise<IDBDatabase> | undefined;

  async list(): Promise<Song[]> {
    const transaction = await this.begin(
      [SONGS, FILES, PLAYER_DATA],
      'readonly',
    );
    const { allFolderData, allPlayerData } = await readAllRecords(transaction);

    return Promise.all(
      allFolderData.map((folderData) =>
        toSong(transaction, folderData, allPlayerData.get(folderData.id)),
      ),
    );
  }

  async find(id: string): Promise<Song | undefined> {
    const transaction = await this.begin(
      [SONGS, FILES, PLAYER_DATA],
      'readonly',
    );
    const [folderData, playerData] = await readRecord(transaction, id);

    return folderData && toSong(transaction, folderData, playerData);
  }

  /**
   * A Song from the Library with its chart file. Its audio isn't read here:
   * the Song links to it, for `readFile`.
   */
  async open(id: string): Promise<OpenedSong> {
    const transaction = await this.begin(
      [SONGS, FILES, PLAYER_DATA],
      'readonly',
    );
    const [[folderData, playerData], files] = await Promise.all([
      readRecord(transaction, id),
      readChartFiles(transaction, id),
    ]);

    if (!folderData) {
      throw new Error(`No Song "${id}" in the Library`);
    }

    return openStoredSong(
      toRecord(id, folderData, playerData),
      unpackedFiles(id, files),
    );
  }

  /**
   * Stores a downloaded Song, recovering its Player data. Its files and its
   * place in the Library are one transaction, so an interruption leaves neither.
   */
  async add(id: string, files: UnpackedFiles): Promise<Song> {
    const details = readSongDetails(unpackedFiles(id, files));

    // Without a Difficulty, the Library would never show it.
    if (!details?.drumDifficulties?.length) {
      throw new UnreadableSongError('The files have no readable Drum part');
    }

    const folderData: StoredFolderData = {
      ...details,
      id,
      dir: '',
      updatedAt: new Date().toISOString(),
    };
    const transaction = await this.begin(
      [SONGS, FILES, PLAYER_DATA],
      'readwrite',
    );
    const stored = completed(transaction);

    files.forEach((data, name) =>
      transaction.objectStore(FILES).put(new Blob([data]), [id, name]),
    );
    transaction.objectStore(SONGS).put(folderData);

    const kept: IDBRequest<PlayerData | undefined> = transaction
      .objectStore(PLAYER_DATA)
      .get(id);

    // Only the transaction says why it failed, such as a lack of space.
    await stored;

    return readStoredSong(
      toRecord(id, folderData, kept.result),
      unpackedFiles(id, files),
    );
  }

  /** All the Player data, also of Songs that aren't in the Library. */
  async exportPlayerData(): Promise<PlayerDataFile> {
    const transaction = await this.begin([SONGS, PLAYER_DATA], 'readonly');
    const { allFolderData, allPlayerData } = await readAllRecords(transaction);
    const byId = new Map(allFolderData.map((data) => [data.id, data]));

    return toPlayerDataFile(
      [...allPlayerData].map(([id, playerData]) => {
        const { name, artist } = byId.get(id) ?? playerData;

        return { id, name, artist, playerData };
      }),
    );
  }

  /** How many Edited Drum parts importing `file` would replace. */
  async countReplacedDrumParts(file: PlayerDataFile): Promise<number> {
    const transaction = await this.begin([SONGS, PLAYER_DATA], 'readonly');
    const { allPlayerData } = await readAllRecords(transaction);

    return Object.entries(file.songs).reduce(
      (count, [id, song]) =>
        count + countReplacedDrumParts(allPlayerData.get(id) ?? {}, song),
      0,
    );
  }

  /**
   * Stores all the Player data in `file`, or none of it if that fails. What is
   * for Songs that aren't in the Library stays for `add` to recover.
   */
  async importPlayerData(file: PlayerDataFile): Promise<void> {
    const transaction = await this.begin([PLAYER_DATA], 'readwrite');
    const stored = completed(transaction);
    const store = transaction.objectStore(PLAYER_DATA);

    Object.entries(file.songs).forEach(([id, song]) => {
      const request: IDBRequest<StoredPlayerData | undefined> = store.get(id);

      request.onsuccess = () => {
        const { name, artist } = song;

        store.put(withImported({ ...request.result, name, artist }, song), id);
      };
    });

    await stored;
  }

  /** How many Edited Drum parts are of Songs that aren't in the Library. */
  async countWaitingDrumParts(): Promise<number> {
    const transaction = await this.begin([SONGS, PLAYER_DATA], 'readonly');
    const { allFolderData, allPlayerData } = await readAllRecords(transaction);

    allFolderData.forEach(({ id }) => allPlayerData.delete(id));

    return [...allPlayerData.values()].reduce(
      (count, { editedDrumParts = {} }) =>
        count + Object.keys(editedDrumParts).length,
      0,
    );
  }

  /**
   * Deletes a Song's files and takes it out of the Library. Its Player data
   * stays, for `add` to recover. Only the drummer asks for this.
   */
  async remove(id: string): Promise<void> {
    const transaction = await this.begin([SONGS, FILES], 'readwrite');
    const stored = completed(transaction);
    const removed: IDBRequest<StoredFolderData | undefined> = transaction
      .objectStore(SONGS)
      .get(id);

    transaction.objectStore(SONGS).delete(id);
    // An array sorts after every string, so this covers any file name.
    transaction.objectStore(FILES).delete(IDBKeyRange.bound([id], [id, []]));

    await stored;

    if (removed.result) {
      // Only once the space is free: with none left, writing in the same
      // transaction would stop the removal. The Song is gone even if this fails.
      await this.keepNameAndArtist(removed.result).catch(() => {});
    }
  }

  async setLike(id: string, liked: boolean): Promise<void> {
    const transaction = await this.begin([PLAYER_DATA], 'readwrite');
    const stored = completed(transaction);
    const store = transaction.objectStore(PLAYER_DATA);
    const request: IDBRequest<PlayerData | undefined> = store.get(id);

    request.onsuccess = () => store.put({ ...request.result, liked }, id);

    await stored;
  }

  /**
   * Stores every edit of one difficulty, replacing its earlier ones unless
   * they are an Outdated Edited Drum part.
   */
  saveEditedDrumPart(
    id: string,
    difficulty: Difficulty,
    part: EditedDrumPart,
  ): Promise<Song> {
    return this.changePlayerData(id, (playerData) =>
      withEditedDrumPart(playerData, difficulty, part),
    );
  }

  /**
   * Deletes every edit of one difficulty, even an Outdated Edited Drum part.
   * Only the drummer asks for this.
   */
  discardEditedDrumPart(id: string, difficulty: Difficulty): Promise<Song> {
    return this.changePlayerData(id, (playerData) =>
      withoutEditedDrumPart(playerData, difficulty),
    );
  }

  /** The file a Song's record links to, such as its album cover. */
  async readFile(link: string): Promise<Blob | undefined> {
    const transaction = await this.begin([FILES], 'readonly');

    return resultOf(transaction.objectStore(FILES).get(fromLink(link)));
  }

  /**
   * Asks the browser not to clear what is stored here when space runs low. It
   * may refuse now and agree later, once the drummer has used the app more.
   */
  async protect(): Promise<void> {
    // Missing outside a secure context.
    await navigator.storage?.persist?.();
  }

  /**
   * Changes the Player data of a Song in the Library. Reading and writing it is
   * one transaction, so changes made in quick succession don't undo each other.
   */
  private async changePlayerData(
    id: string,
    change: (playerData: PlayerData) => PlayerData,
  ): Promise<Song> {
    const transaction = await this.begin(
      [SONGS, FILES, PLAYER_DATA],
      'readwrite',
    );
    const [folderData, playerData = {}] = await readRecord(transaction, id);

    if (!folderData) {
      throw new Error(`No Song "${id}" in the Library`);
    }

    const changed = change(playerData);

    transaction.objectStore(PLAYER_DATA).put(changed, id);

    const [song] = await Promise.all([
      toSong(transaction, folderData, changed),
      completed(transaction),
    ]);

    return song;
  }

  /** Keeps a removed Song's name and artist with its Player data, if any. */
  private async keepNameAndArtist({
    id,
    name,
    artist,
  }: StoredFolderData): Promise<void> {
    const transaction = await this.begin([PLAYER_DATA], 'readwrite');
    const stored = completed(transaction);
    const store = transaction.objectStore(PLAYER_DATA);
    const request: IDBRequest<StoredPlayerData | undefined> = store.get(id);

    request.onsuccess = () => {
      if (request.result) {
        store.put({ ...request.result, name, artist }, id);
      }
    };

    await stored;
  }

  private async begin(
    stores: string[],
    mode: IDBTransactionMode,
  ): Promise<IDBTransaction> {
    this.database ??= this.connect();

    return (await this.database).transaction(stores, mode);
  }

  /** Opens the database, to be opened again if that fails or it is closed. */
  private async connect(): Promise<IDBDatabase> {
    const forget = () => {
      this.database = undefined;
    };

    try {
      const database = await openDatabase();

      database.onclose = forget;
      // A newer version of the app, in another tab, can't open it until then.
      database.onversionchange = () => {
        database.close();
        forget();
      };

      return database;
    } catch (error) {
      forget();

      throw error;
    }
  }
}
