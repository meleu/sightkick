import { useState } from 'react';
import { Popover } from 'antd';
import { faEllipsisVertical } from '@fortawesome/free-solid-svg-icons';
import { useCapabilities } from '../../context/CapabilitiesContext';
import { useStemToolsContext } from '../../context/StemToolsContext';
import { popoverOpenChange, popoverStyles } from '../../overlayStyles';
import { IconButton } from '../IconButton';
import { SongMenuContent } from './SongMenuContent';

interface Props {
  dir: string;
  canSplit: boolean;
  splitting: boolean;
  onSplit: () => void;
}

export function SongMenu({ dir, canSplit, splitting, onSplit }: Props) {
  const { songFolders, stemSplitting } = useCapabilities();
  const { stemToolsStatus } = useStemToolsContext();
  const [isOpen, setIsOpen] = useState(false);
  const showSplit = stemSplitting && stemToolsStatus === 'ready' && canSplit;
  const close = () => setIsOpen(false);

  // The menu holds nothing else.
  if (!songFolders && !showSplit) {
    return null;
  }

  return (
    <Popover
      open={isOpen}
      onOpenChange={popoverOpenChange(setIsOpen)}
      trigger="click"
      placement="bottomRight"
      styles={{
        ...popoverStyles,
        container: { ...popoverStyles.container, padding: 0 },
      }}
      content={
        <div onClick={(event) => event.stopPropagation()}>
          <SongMenuContent
            showSplit={showSplit}
            splitting={splitting}
            onOpenDirectory={() => {
              window.electron.ipcRenderer.sendMessage(
                'open-song-directory',
                dir,
              );
              close();
            }}
            onSplit={() => {
              onSplit();
              close();
            }}
          />
        </div>
      }
    >
      <IconButton
        data-testid="song-menu-trigger"
        className="mt-auto"
        icon={faEllipsisVertical}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      />
    </Popover>
  );
}
