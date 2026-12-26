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
} from '../storedSong';
import { FolderData, PlayerData, Song } from '../types';

const DATABASE = 'sightkick';
/** One entry per downloaded Song: the Library. */
const SONGS = 'songs';
/** Song files, by Song id and file name. */
const FILES = 'files';
/** Player data by Song id. It never goes when a download does. */
const PLAYER_DATA = 'player-data';

/** The files of a downloaded Song, by name. */
export type UnpackedFiles = Map<string, Uint8Array<ArrayBuffer>>;

type StoredFolderData = FolderData & { id: string };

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

function toSong(folderData: StoredFolderData, playerData?: PlayerData): Song {
  // Only Edited Drum parts need the files, and the browser can't save any yet.
  return readStoredSong(
    toRecord(folderData.id, folderData, playerData),
    unpackedFiles(folderData.id, new Map()),
  );
}

/** The browser version's Library and Player data, in the browser's storage. */
export class SongStore {
  private database: Promise<IDBDatabase> | undefined;

  async list(): Promise<Song[]> {
    const transaction = await this.begin([SONGS, PLAYER_DATA], 'readonly');
    const playerData = transaction.objectStore(PLAYER_DATA);
    const [allFolderData, ids, values] = await Promise.all([
      resultOf<StoredFolderData[]>(transaction.objectStore(SONGS).getAll()),
      resultOf(playerData.getAllKeys()),
      resultOf<PlayerData[]>(playerData.getAll()),
    ]);
    const byId = new Map(ids.map((id, i) => [id, values[i]]));

    return allFolderData.map((folderData) =>
      toSong(folderData, byId.get(folderData.id)),
    );
  }

  async find(id: string): Promise<Song | undefined> {
    const transaction = await this.begin([SONGS, PLAYER_DATA], 'readonly');
    const [folderData, playerData] = await Promise.all([
      resultOf<StoredFolderData | undefined>(
        transaction.objectStore(SONGS).get(id),
      ),
      resultOf<PlayerData | undefined>(
        transaction.objectStore(PLAYER_DATA).get(id),
      ),
    ]);

    return folderData && toSong(folderData, playerData);
  }

  /**
   * A Song from the Library with its chart file. Its audio isn't read here:
   * the Song links to it, for `readFile`.
   */
  async open(id: string): Promise<OpenedSong> {
    const names = [chartFileName('mid'), chartFileName('chart'), SONG_INI];
    const transaction = await this.begin(
      [SONGS, FILES, PLAYER_DATA],
      'readonly',
    );
    const [folderData, playerData, ...blobs] = await Promise.all([
      resultOf<StoredFolderData | undefined>(
        transaction.objectStore(SONGS).get(id),
      ),
      resultOf<PlayerData | undefined>(
        transaction.objectStore(PLAYER_DATA).get(id),
      ),
      ...names.map((name) =>
        resultOf<Blob | undefined>(
          transaction.objectStore(FILES).get([id, name]),
        ),
      ),
    ]);

    if (!folderData) {
      throw new Error(`No Song "${id}" in the Library`);
    }

    const files: UnpackedFiles = new Map();

    await Promise.all(
      blobs.map(async (blob, i) => {
        if (blob) {
          files.set(names[i], new Uint8Array(await blob.arrayBuffer()));
        }
      }),
    );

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

    const playerData = resultOf<PlayerData | undefined>(
      transaction.objectStore(PLAYER_DATA).get(id),
    );
    const [kept] = await Promise.all([playerData, stored]);

    return toSong(folderData, kept);
  }

  async setLike(id: string, liked: boolean): Promise<void> {
    const transaction = await this.begin([PLAYER_DATA], 'readwrite');
    const stored = completed(transaction);
    const store = transaction.objectStore(PLAYER_DATA);
    const request: IDBRequest<PlayerData | undefined> = store.get(id);

    request.onsuccess = () => store.put({ ...request.result, liked }, id);

    await stored;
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
