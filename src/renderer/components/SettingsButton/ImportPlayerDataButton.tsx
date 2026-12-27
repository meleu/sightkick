import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { App, Button } from 'antd';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFileImport } from '@fortawesome/free-solid-svg-icons';
import type { PlayerDataFile } from '../../../playerDataFile';
import {
  IpcCheckPlayerDataFileResponse,
  IpcImportPlayerDataResponse,
  IpcResult,
  isIpcError,
} from '../../../types';
import { MODAL_ABOVE_POPOVER_Z_INDEX } from '../../overlayStyles';
import { Tooltip } from '../Tooltip';

export function ImportPlayerDataButton() {
  const { notification, modal } = App.useApp();
  const [isImporting, setIsImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const importFile = (file: PlayerDataFile) =>
      window.electron.ipcRenderer.sendMessage('import-player-data', file);

    return window.electron.ipcRenderer.on<
      IpcResult<IpcCheckPlayerDataFileResponse>
    >('check-player-data-file', (payload) => {
      if (isIpcError(payload)) {
        setIsImporting(false);
        notification.error({
          title: "Couldn't import that file",
          description: `${payload.error} Nothing was changed.`,
          placement: 'bottomRight',
        });

        return;
      }

      const { file, replacedDrumParts } = payload;

      if (replacedDrumParts === 0) {
        importFile(file);

        return;
      }

      void modal.confirm({
        title:
          replacedDrumParts === 1
            ? 'Replace 1 Edited Drum part?'
            : `Replace ${replacedDrumParts} Edited Drum parts?`,
        content:
          "The file has its own edits for what you edited here. Yours will be lost, and can't be brought back.",
        okText: 'Replace',
        okButtonProps: { danger: true },
        zIndex: MODAL_ABOVE_POPOVER_Z_INDEX,
        onOk: () => importFile(file),
        onCancel: () => setIsImporting(false),
      });
    });
  }, [notification, modal]);
  useEffect(() => {
    return window.electron.ipcRenderer.on<
      IpcResult<IpcImportPlayerDataResponse>
    >('import-player-data', (payload) => {
      setIsImporting(false);

      if (isIpcError(payload)) {
        notification.error({
          title: "Couldn't import your Player data",
          description: 'Something went wrong while saving it. Try again.',
          placement: 'bottomRight',
        });

        return;
      }

      notification.success({
        title: 'Player data imported',
        placement: 'bottomRight',
      });
    });
  }, [notification]);

  const checkFile = ({ target }: ChangeEvent<HTMLInputElement>) => {
    const file = target.files?.[0];

    if (file) {
      setIsImporting(true);
      window.electron.ipcRenderer.sendMessage('check-player-data-file', file);
    }

    // Otherwise choosing the same file again wouldn't be a change.
    target.value = '';
  };

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="hidden"
        data-testid="player-data-file"
        onChange={checkFile}
      />
      <Tooltip
        title="Restores likes and edits from a file that you exported"
        placement="bottom"
      >
        <Button
          icon={<FontAwesomeIcon icon={faFileImport} />}
          onClick={() => fileInput.current?.click()}
          disabled={isImporting}
        >
          Import Player data
        </Button>
      </Tooltip>
    </>
  );
}
