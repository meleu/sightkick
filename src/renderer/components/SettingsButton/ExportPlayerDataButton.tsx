import { useEffect, useState } from 'react';
import { App, Button } from 'antd';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFileExport } from '@fortawesome/free-solid-svg-icons';
import {
  IpcExportPlayerDataResponse,
  IpcResult,
  isIpcError,
} from '../../../types';
import { Tooltip } from '../Tooltip';

export function ExportPlayerDataButton() {
  const { notification } = App.useApp();
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    return window.electron.ipcRenderer.on<
      IpcResult<IpcExportPlayerDataResponse>
    >('export-player-data', (payload) => {
      setIsExporting(false);

      // The browser itself shows a file that was saved.
      if (isIpcError(payload)) {
        notification.error({
          title: "Couldn't export your Player data",
          description: 'No file was saved. Try again.',
          placement: 'bottomRight',
        });
      }
    });
  }, [notification]);

  const exportPlayerData = () => {
    setIsExporting(true);
    window.electron.ipcRenderer.sendMessage('export-player-data');
  };

  return (
    <Tooltip
      title="Saves your likes and edits to a file, as a backup or to move them to another browser or device"
      placement="bottom"
    >
      <Button
        icon={<FontAwesomeIcon icon={faFileExport} />}
        onClick={exportPlayerData}
        disabled={isExporting}
      >
        Export Player data
      </Button>
    </Tooltip>
  );
}
