import { Fragment, ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faFolder,
  faHandScissors,
  faTrash,
  IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { Divider } from 'antd';

interface Props {
  showOpenDirectory: boolean;
  showSplit: boolean;
  showRemoveDownload: boolean;
  splitting: boolean;
  onOpenDirectory: () => void;
  onSplit: () => void;
  onRemoveDownload: () => void;
}

interface MenuButtonProps {
  icon: IconDefinition;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function MenuButton({ icon, disabled, onClick, children }: MenuButtonProps) {
  return (
    <button
      className="flex items-center gap-3 px-4 py-2 text-text-muted hover:text-text cursor-pointer bg-transparent border-0 whitespace-nowrap w-full text-left disabled:opacity-40 disabled:cursor-default"
      disabled={disabled}
      onClick={onClick}
    >
      <FontAwesomeIcon icon={icon} className="w-4" />
      {children}
    </button>
  );
}

export function SongMenuContent({
  showOpenDirectory,
  showSplit,
  showRemoveDownload,
  splitting,
  onOpenDirectory,
  onSplit,
  onRemoveDownload,
}: Props) {
  const items = [
    showOpenDirectory && (
      <MenuButton key="open" icon={faFolder} onClick={onOpenDirectory}>
        Open song directory
      </MenuButton>
    ),
    showSplit && (
      <MenuButton
        key="split"
        icon={faHandScissors}
        disabled={splitting}
        onClick={onSplit}
      >
        {splitting ? 'Splitting…' : 'Split stems'}
      </MenuButton>
    ),
    showRemoveDownload && (
      <MenuButton key="remove" icon={faTrash} onClick={onRemoveDownload}>
        Remove download
      </MenuButton>
    ),
  ].filter((item) => item !== false);

  return items.map((item, index) => (
    <Fragment key={item.key}>
      {index > 0 && <Divider />}
      {item}
    </Fragment>
  ));
}
