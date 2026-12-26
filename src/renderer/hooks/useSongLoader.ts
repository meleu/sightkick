import { useEffect, useState } from 'react';
import { App } from 'antd';
import {
  AudioData,
  DrumPartFingerprint,
  IpcLoadSongResponse,
  IpcResult,
  isIpcError,
  Song,
} from '../../types';
import { useCapabilities } from '../context/CapabilitiesContext';
import { ReadSongFile, useReadSongFile } from '../context/SongFilesContext';
import { useReturnToLibrary } from './useReturnToLibrary';
import { TrackConfig } from '../services/audio-player/types';

interface SongLoaderResult {
  fileData: Buffer | Uint8Array | undefined;
  format: 'mid' | 'chart';
  songData: Song | undefined;
  /** What the Song's Drum parts are now, to tell whether stored edits fit. */
  fingerprint: DrumPartFingerprint | undefined;
  trackData: TrackConfig[];
}

/** Every drums stem as one track, placed first, then a track per other file. */
function toTracks(audio: AudioData[]): TrackConfig[] {
  const drums = audio
    .filter((file) => file.name.includes('drums'))
    .map((file) => file.src);
  const other = audio
    .filter((file) => !file.name.includes('drums'))
    .map((file) => ({ urls: [file.src], name: file.name }));

  return [...(drums.length ? [{ name: 'drums', urls: drums }] : []), ...other];
}

export function useSongLoader(id: string | undefined): SongLoaderResult {
  const [fileData, setFileData] = useState<Buffer | Uint8Array>();
  const [format, setFormat] = useState<'mid' | 'chart'>('mid');
  const [songData, setSongData] = useState<Song>();
  const [fingerprint, setFingerprint] = useState<DrumPartFingerprint>();
  const [trackData, setTrackData] = useState<TrackConfig[]>([]);
  const { notification } = App.useApp();
  const { songFolders } = useCapabilities();
  const readSongFile = useReadSongFile();
  const returnToLibrary = useReturnToLibrary();

  useEffect(() => {
    let closed = false;
    let createdUrls: string[] = [];
    /** The audio at URLs that last until the Song is closed. */
    const withUrls = async (
      audio: AudioData[],
      read: ReadSongFile,
    ): Promise<AudioData[]> => {
      const files = await Promise.all(
        audio.map(async ({ src }) => {
          const file = await read(src);

          if (!file) {
            throw new Error(`No file "${src}"`);
          }

          return file;
        }),
      );

      if (closed) {
        return [];
      }

      createdUrls = files.map((file) => URL.createObjectURL(file));

      return audio.map((data, i) => ({ ...data, src: createdUrls[i] }));
    };
    const fail = () => {
      notification.error({
        title: "Couldn't open this song",
        description: songFolders
          ? 'The chart file may have been moved or deleted. Rescan your library from the song list to refresh it.'
          : "Its files couldn't be read from this browser's storage. Reload the page and try again.",
        placement: 'bottomRight',
      });
      returnToLibrary();
    };
    const show = (payload: IpcLoadSongResponse, audio: AudioData[]) => {
      setFileData(payload.fileData);
      setFingerprint(payload.fingerprint);
      setFormat(payload.data.format);
      setSongData(payload.data);
      setTrackData(toTracks(audio));
    };
    const off = window.electron.ipcRenderer.once<
      IpcResult<IpcLoadSongResponse>
    >('load-song', (payload) => {
      if (isIpcError(payload)) {
        fail();

        return;
      }

      const { audio } = payload.data;

      if (!readSongFile) {
        show(payload, audio);

        return;
      }

      withUrls(audio, readSongFile).then(
        (served) => {
          if (!closed) {
            show(payload, served);
          }
        },
        () => {
          if (!closed) {
            fail();
          }
        },
      );
    });

    window.electron.ipcRenderer.sendMessage('load-song', id);

    return () => {
      closed = true;
      off();
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [id, notification, returnToLibrary, readSongFile, songFolders]);

  return { fileData, format, songData, fingerprint, trackData };
}
