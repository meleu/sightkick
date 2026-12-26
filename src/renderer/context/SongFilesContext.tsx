import { createContext, useContext, useEffect, useState } from 'react';

/** Reads the stored file that a Song links to. */
export type ReadSongFile = (link: string) => Promise<Blob | undefined>;

/** Without a reader, what a Song links to is already a URL, as on desktop. */
const SongFilesContext = createContext<ReadSongFile | undefined>(undefined);

export const SongFilesProvider = SongFilesContext.Provider;

export function useReadSongFile(): ReadSongFile | undefined {
  return useContext(SongFilesContext);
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

    let released = false;
    let created: string | undefined;

    readSongFile(link)
      .then((file) => {
        if (file && !released) {
          created = URL.createObjectURL(file);
          setUrl(created);
        }
      })
      // A file that can't be read is shown as one the Song doesn't have.
      .catch(() => {});

    return () => {
      released = true;

      if (created) {
        URL.revokeObjectURL(created);
      }
    };
  }, [readSongFile, link]);

  return readSongFile ? link && url : link;
}
