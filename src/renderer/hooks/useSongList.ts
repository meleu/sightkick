import { useCallback, useEffect, useState } from 'react';
import { App } from 'antd';
import {
  IpcImportPlayerDataResponse,
  IpcLoadSongListResponse,
  IpcRemoveDownloadResponse,
  IpcResult,
  IpcScanProgressResponse,
  IpcSplitSongResponse,
  isIpcError,
  Song,
} from '../../types';
import { useApp } from '../context/AppContext';
import { useCapabilities } from '../context/CapabilitiesContext';

export function useSongList() {
  const [songList, setSongList] = useState<Song[]>([]);
  /** Puts a Song main has just saved in place of the listed one. */
  const replaceSong = useCallback((song: Song) => {
    setSongList((prev) => prev.map((s) => (s.id === song.id ? song : s)));
  }, []);
  const [splittingIds, setSplittingIds] = useState<Set<string>>(new Set());
  const [splitProgress, setSplitProgress] = useState<Map<string, number>>(
    new Map(),
  );
  const [scanProgress, setScanProgress] = useState<IpcScanProgressResponse>();
  const { notification, modal } = App.useApp();
  const { setCurrentPath } = useApp();
  const { songFolders } = useCapabilities();

  useEffect(() => {
    window.electron.ipcRenderer.sendMessage('load-song-list');

    return window.electron.ipcRenderer.once<IpcResult<IpcLoadSongListResponse>>(
      'load-song-list',
      (payload) => {
        if (isIpcError(payload)) {
          notification.error({
            title: "Couldn't load your songs",
            description: songFolders
              ? 'Something went wrong reading your library. Rescan the folder to refresh it.'
              : 'Something went wrong reading your Library. Reload the page to try again.',
            placement: 'bottomRight',
          });

          return;
        }

        setSongList(payload.songs);
        setCurrentPath(payload.lastOpenedPath);
      },
    );
  }, [setCurrentPath, notification, songFolders]);
  useEffect(() => {
    return window.electron.ipcRenderer.on<
      IpcResult<IpcLoadSongListResponse | IpcScanProgressResponse>
    >('rescan-songs', (payload) => {
      if (isIpcError(payload)) {
        setScanProgress(undefined);
        notification.error({
          title: "Couldn't scan your library",
          description:
            'Check that the folder still exists and try rescanning again.',
          placement: 'bottomRight',
        });

        return;
      }

      if ('total' in payload) {
        setScanProgress(payload);

        return;
      }

      setSongList(payload.songs);
      setCurrentPath(payload.lastOpenedPath);
      setScanProgress(undefined);
    });
  }, [setCurrentPath, notification]);
  useEffect(() => {
    return window.electron.ipcRenderer.on<IpcResult<Song>>(
      'record-score',
      (payload) => {
        if (isIpcError(payload)) {
          notification.error({
            title: "Couldn't save your progress",
            description:
              'Your latest score may not have been saved. Try again.',
            placement: 'bottomRight',
          });

          return;
        }

        replaceSong(payload);
      },
    );
  }, [notification, replaceSong]);
  useEffect(() => {
    // The open Song reports failures; the list only takes the saved Song.
    const replaceSaved = (payload: IpcResult<Song>) => {
      if (!isIpcError(payload)) {
        replaceSong(payload);
      }
    };
    const offSave = window.electron.ipcRenderer.on<IpcResult<Song>>(
      'save-edited-drum-part',
      replaceSaved,
    );
    const offDiscard = window.electron.ipcRenderer.on<IpcResult<Song>>(
      'discard-edited-drum-part',
      replaceSaved,
    );

    return () => {
      offSave();
      offDiscard();
    };
  }, [replaceSong]);
  useEffect(() => {
    return window.electron.ipcRenderer.on<IpcSplitSongResponse>(
      'split-song',
      ({ id, progress, success, song, error, cancelled }) => {
        if (progress !== undefined) {
          setSplitProgress((prev) => new Map(prev).set(id, progress));

          return;
        }

        setSplittingIds((prev) => {
          const next = new Set(prev);

          next.delete(id);

          return next;
        });
        setSplitProgress((prev) => {
          const next = new Map(prev);

          next.delete(id);

          return next;
        });

        if (success && song) {
          setSongList((prev) => prev.map((s) => (s.id === id ? song : s)));
          notification.success({
            title: `"${song.name}" split successfully`,
            placement: 'bottomRight',
          });
        } else if (cancelled) {
          notification.info({
            title: 'Split cancelled',
            placement: 'bottomRight',
          });
        } else {
          notification.error({
            title: 'Split failed',
            description: error,
            placement: 'bottomRight',
          });
        }
      },
    );
  }, [notification]);

  useEffect(() => {
    return window.electron.ipcRenderer.on<IpcResult<IpcRemoveDownloadResponse>>(
      'remove-download',
      (payload) => {
        if (isIpcError(payload)) {
          notification.error({
            title: "Couldn't remove the download",
            description: 'The Song is still in your Library. Try again.',
            placement: 'bottomRight',
          });

          return;
        }

        setSongList((prev) => prev.filter((s) => s.id !== payload.id));
      },
    );
  }, [notification]);

  useEffect(() => {
    // The settings report failures; the list only takes the Songs.
    return window.electron.ipcRenderer.on<
      IpcResult<IpcImportPlayerDataResponse>
    >('import-player-data', (payload) => {
      if (isIpcError(payload)) {
        return;
      }

      if (payload.songs) {
        setSongList(payload.songs);
      } else {
        notification.error({
          title: "Couldn't load your songs",
          description:
            'Your Player data was imported. Reload the page to see it.',
          placement: 'bottomRight',
        });
      }
    });
  }, [notification]);

  const handleSplit = useCallback(
    (id: string) => {
      setSplittingIds((prev) => new Set(prev).add(id));
      window.electron.ipcRenderer.sendMessage('split-song', id);
      notification.info({
        title: `Splitting "${songList.find((s) => s.id === id)?.name}"`,
        description: "You will be notified when it's done",
        placement: 'bottomRight',
      });
    },
    [songList, notification],
  );
  const handleLikeChange = useCallback(
    (id: string, liked: boolean) => {
      const song = songList.find((s) => s.id === id);

      if (!song) {
        return;
      }

      window.electron.ipcRenderer.sendMessage('like-song', id, liked);
      setSongList((prev) =>
        prev.map((s) => (s.id === id ? { ...s, liked } : s)),
      );
    },
    [songList],
  );
  const handleRemoveDownload = useCallback(
    (id: string) => {
      const song = songList.find((s) => s.id === id);

      if (!song) {
        return;
      }

      void modal.confirm({
        title: `Remove the download of "${song.name}"?`,
        content:
          'This frees up space. Your like and edits are kept, and come back if you download the Song again.',
        okText: 'Remove',
        okButtonProps: { danger: true },
        onOk: () =>
          window.electron.ipcRenderer.sendMessage('remove-download', id),
      });
    },
    [songList, modal],
  );
  const addSong = useCallback((song: Song) => {
    // A deleted song that is downloaded again may still be listed.
    setSongList((prev) => [...prev.filter((s) => s.id !== song.id), song]);
  }, []);

  return {
    songList,
    splittingIds,
    splitProgress,
    scanProgress,
    handleSplit,
    handleLikeChange,
    handleRemoveDownload,
    addSong,
  };
}
