import { useEffect, useState } from 'react';
import {
  IpcCountWaitingDrumPartsResponse,
  IpcResult,
  isIpcError,
  Song,
} from '../../types';
import { useCapabilities } from '../context/CapabilitiesContext';

/**
 * How many Edited Drum parts are of Songs that aren't in the Library, counted
 * again whenever `songList` changes, as after an import or a download.
 */
export function useWaitingDrumParts(songList: Song[]): number {
  const { playerDataFiles } = useCapabilities();
  const [waitingDrumParts, setWaitingDrumParts] = useState(0);

  useEffect(() => {
    return window.electron.ipcRenderer.on<
      IpcResult<IpcCountWaitingDrumPartsResponse>
    >('count-waiting-drum-parts', (payload) => {
      if (!isIpcError(payload)) {
        setWaitingDrumParts(payload.waitingDrumParts);
      }
    });
  }, []);
  useEffect(() => {
    if (playerDataFiles) {
      window.electron.ipcRenderer.sendMessage('count-waiting-drum-parts');
    }
  }, [playerDataFiles, songList]);

  return waitingDrumParts;
}
