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
import {
  ServedFiles,
  serveSongFiles,
  useReadSongFile,
} from '../context/SongFilesContext';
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
    let served: ServedFiles | undefined;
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

      served = serveSongFiles(
        readSongFile,
        audio.map(({ src }) => src),
      );
      served.urls.then(
        (urls) =>
          show(
            payload,
            audio.map((data, i) => ({ ...data, src: urls[i] })),
          ),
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
      served?.release();
    };
  }, [id, notification, returnToLibrary, readSongFile, songFolders]);

  return { fileData, format, songData, fingerprint, trackData };
}
