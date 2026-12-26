import { createContext, useContext, useEffect, useState } from 'react';

/** Reads the stored file that a Song links to. */
export type ReadSongFile = (link: string) => Promise<Blob | undefined>;

/** Without a reader, what a Song links to is already a URL, as on desktop. */
const SongFilesContext = createContext<ReadSongFile | undefined>(undefined);

export const SongFilesProvider = SongFilesContext.Provider;

export function useReadSongFile(): ReadSongFile | undefined {
  return useContext(SongFilesContext);
}

export interface ServedFiles {
  /** One per link. Rejects if a file can't be read or was released first. */
  urls: Promise<string[]>;
  release: () => void;
}

/** Makes URLs for the stored files that a Song links to, until released. */
export function serveSongFiles(
  read: ReadSongFile,
  links: string[],
): ServedFiles {
  let released = false;
  let created: string[] = [];
  const serve = async () => {
    const files = await Promise.all(links.map(read));
    const found = files.filter((file) => file !== undefined);

    if (released || found.length < links.length) {
      throw new Error('The files are missing or no longer needed');
    }

    created = found.map((file) => URL.createObjectURL(file));

    return created;
  };

  return {
    urls: serve(),
    release: () => {
      released = true;
      created.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}

/**
 * A URL for a file a Song links to, once there is one. A URL made from a stored
 * file is released when the component unmounts or `link` changes.
 */
export function useSongFileUrl(link: string | undefined): string | undefined {
  const readSongFile = useReadSongFile();
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    if (!readSongFile || !link) {
      return undefined;
    }

    const { urls, release } = serveSongFiles(readSongFile, [link]);

    urls
      .then(([created]) => setUrl(created))
      // A file that can't be read is shown as one the Song doesn't have.
      .catch(() => {});

    return release;
  }, [readSongFile, link]);

  return readSongFile ? link && url : link;
}
