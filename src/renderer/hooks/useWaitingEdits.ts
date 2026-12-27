import { useEffect, useState } from 'react';
import {
  IpcCountWaitingEditsResponse,
  IpcResult,
  isIpcError,
  Song,
} from '../../types';
import { useCapabilities } from '../context/CapabilitiesContext';

/**
 * How many Edited Drum parts are of Songs that aren't in the Library, counted
 * again whenever `songList` changes, as after an import or a download.
 */
export function useWaitingEdits(songList: Song[]): number {
  const { playerDataFiles } = useCapabilities();
  const [waitingEdits, setWaitingEdits] = useState(0);

  useEffect(() => {
    return window.electron.ipcRenderer.on<
      IpcResult<IpcCountWaitingEditsResponse>
    >('count-waiting-edits', (payload) => {
      if (!isIpcError(payload)) {
        setWaitingEdits(payload.drumParts);
      }
    });
  }, []);
  useEffect(() => {
    if (playerDataFiles) {
      window.electron.ipcRenderer.sendMessage('count-waiting-edits');
    }
  }, [playerDataFiles, songList]);

  return waitingEdits;
}
