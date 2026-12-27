import { Button, Divider, Progress } from 'antd';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowsRotate,
  faDrum,
  faFolder,
} from '@fortawesome/free-solid-svg-icons';
import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { StemToolsPanel } from '../../context/StemToolsContext';
import { useCapabilities } from '../../context/CapabilitiesContext';
import { useApp } from '../../context/AppContext';
import { Tooltip } from '../Tooltip';
import { SupportButton } from '../SupportButton/SupportButton';
import { DISCORD_URL } from './constants';
import { ExportPlayerDataButton } from './ExportPlayerDataButton';
import { ImportPlayerDataButton } from './ImportPlayerDataButton';

interface Props {
  scanPercent?: number;
  onSetupInput: () => void;
  currentInputName?: string;
  /** How many Edited Drum parts are of Songs that aren't in the Library. */
  waitingDrumParts?: number;
}

export function SongListSettings({
  scanPercent,
  onSetupInput,
  currentInputName,
  waitingDrumParts = 0,
}: Props) {
  const { currentPath } = useApp();
  const { songFolders, inputSettings, stemSplitting, playerDataFiles } =
    useCapabilities();
  const isScanning = scanPercent !== undefined;
  const selectFolder = () =>
    window.electron.ipcRenderer.sendMessage('rescan-songs');
  const rescan = () =>
    window.electron.ipcRenderer.sendMessage('rescan-songs', false);

  return (
    <>
      {songFolders && (
        <div className="flex gap-2 grow">
          <Tooltip
            title={
              currentPath ??
              'Point this at the folder where your songs will live'
            }
            placement="bottom"
          >
            <Button
              icon={<FontAwesomeIcon icon={faFolder} />}
              onClick={selectFolder}
              disabled={isScanning}
              className="grow"
            >
              {currentPath ? currentPath.split(/[\\/]/).pop() : 'Select folder'}
            </Button>
          </Tooltip>
          {currentPath ? (
            <Tooltip
              title="Picks up any songs you've added since last time"
              placement="bottomLeft"
            >
              <Button
                icon={<FontAwesomeIcon icon={faArrowsRotate} />}
                data-testid="rescan-folder"
                onClick={rescan}
              />
            </Tooltip>
          ) : null}
        </div>
      )}
      {isScanning && (
        <div className="flex flex-col gap-1" data-testid="scan-progress">
          <div className="text-sm text-text-muted">Scanning songs</div>
          <Progress percent={scanPercent} />
        </div>
      )}

      {inputSettings && (
        <Tooltip
          title="Hook up your e-kit (or keyboard) so we can score your hits"
          placement="bottom"
        >
          <Button
            data-testid="setup-input"
            icon={<FontAwesomeIcon icon={faDrum} />}
            onClick={onSetupInput}
          >
            {currentInputName ?? 'Setup input'}
          </Button>
        </Tooltip>
      )}

      {(songFolders || inputSettings) && <Divider />}

      {stemSplitting && (
        <>
          <StemToolsPanel />

          <Divider />
        </>
      )}

      {playerDataFiles && (
        <>
          <ExportPlayerDataButton />
          <ImportPlayerDataButton />
          {waitingDrumParts > 0 && (
            <div
              className="text-sm text-text-muted max-w-90"
              data-testid="waiting-edits"
            >
              {waitingDrumParts === 1
                ? '1 Edited Drum part is waiting for its Song to be downloaded.'
                : `${waitingDrumParts} Edited Drum parts are waiting for their Songs to be downloaded.`}
            </div>
          )}

          <Divider />
        </>
      )}

      <Tooltip title="Join the community" placement="bottom">
        <Button
          icon={<FontAwesomeIcon icon={faDiscord} />}
          onClick={() => window.open(DISCORD_URL)}
        >
          Discord
        </Button>
      </Tooltip>

      <SupportButton />
    </>
  );
}
