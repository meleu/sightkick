import { Button } from 'antd';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowRight,
  faCog,
  faFolder,
  faGlobe,
} from '@fortawesome/free-solid-svg-icons';
import { useCapabilities } from '../../context/CapabilitiesContext';
import { LibraryMode } from '../../types';

interface Props {
  libraryMode: LibraryMode;
  hasFolder: boolean;
  hasSongs: boolean;
  /** Whether the last search failed because Enchor couldn't be reached. */
  needsConnection: boolean;
  onSearchEnchor: () => void;
}

export function EmptySongState({
  libraryMode,
  hasFolder,
  hasSongs,
  needsConnection,
  onSearchEnchor,
}: Props) {
  const { songFolders } = useCapabilities();

  if (libraryMode === 'online' && needsConnection) {
    return (
      <div className="m-auto text-text-faint flex items-center gap-1 flex-col text-center">
        <div>Searching Enchor needs an internet connection.</div>
        <div>Connect and search again.</div>
      </div>
    );
  }

  if (libraryMode === 'online' || hasSongs) {
    return (
      <div className="m-auto text-text-faint flex items-center gap-1 flex-col">
        <div>No songs match your filter.</div>
      </div>
    );
  }

  if (!songFolders) {
    return (
      <div className="m-auto text-text-faint flex items-center gap-3 flex-col text-center">
        <div>Your Library is empty.</div>
        <Button
          icon={<FontAwesomeIcon icon={faGlobe} />}
          onClick={onSearchEnchor}
        >
          Search Enchor
        </Button>
      </div>
    );
  }

  if (hasFolder) {
    return (
      <div className="m-auto text-text-faint flex items-center gap-1 flex-col">
        <div>No songs in this folder.</div>
        <div className="flex items-center gap-2">
          <div>Download some</div>
          <div className="border-2 border-border py-1 px-2 rounded-md">
            <FontAwesomeIcon icon={faGlobe} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="m-auto text-text-faint flex items-center gap-3 flex-col max-w-md text-center">
      <div className="flex flex-col gap-1">
        <div>Pick a folder for your songs.</div>
        <div className="text-xs text-text-dimmer italic">
          (Clone Hero players - you can point to your existing library)
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div>Open settings</div>
        <div className="border-2 border-border py-1 px-2 rounded-md">
          <FontAwesomeIcon icon={faCog} />
        </div>
        <FontAwesomeIcon icon={faArrowRight} />
        <div className="flex items-center border-2 border-border py-1 px-2 rounded-md gap-1">
          <FontAwesomeIcon icon={faFolder} />
          <div>Select folder</div>
        </div>
      </div>
    </div>
  );
}
