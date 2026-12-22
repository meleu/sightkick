import { Button, Modal } from 'antd';
import { Difficulty } from 'scan-chart';
import { useCallback, useRef, useState } from 'react';
import { Song } from '../../types';
import { useInput } from '../context/InputContext';
import { modalStyles, MODAL_ABOVE_POPOVER_Z_INDEX } from '../overlayStyles';
import { GameMode } from '../types';
import { useInputControls } from './useInputControls';

const GAME_MODES: GameMode[] = ['perform', 'practice'];

export type SongToPlay = Pick<Song, 'name' | 'artist'> & {
  difficulty: Difficulty;
};

export function useGameModeSelector() {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedMode, setSelectedMode] = useState<GameMode>('perform');
  const [song, setSong] = useState<SongToPlay>();
  const resolveRef = useRef<(gameMode?: GameMode) => void>(undefined);
  const { controlMapping } = useInput();
  const open = useCallback((songToPlay: SongToPlay) => {
    resolveRef.current?.(undefined);
    setSong(songToPlay);
    setSelectedMode('perform');
    setIsOpen(true);

    return new Promise<GameMode | undefined>((resolve) => {
      resolveRef.current = resolve;
    });
  }, []);
  const close = useCallback((gameMode?: GameMode) => {
    setIsOpen(false);
    resolveRef.current?.(gameMode);
    resolveRef.current = undefined;
  }, []);
  const moveFocus = (delta: number) => {
    setSelectedMode(
      (current) =>
        GAME_MODES[
          (GAME_MODES.indexOf(current) + delta + GAME_MODES.length) %
            GAME_MODES.length
        ],
    );
  };

  useInputControls(
    controlMapping,
    {
      up: () => moveFocus(-1),
      down: () => moveFocus(1),
      confirm: () => close(selectedMode),
      back: () => close(),
    },
    isOpen,
  );

  const element = (
    <Modal
      open={isOpen}
      onCancel={() => close()}
      title={<div className="font-semibold text-xl">Select Game Mode</div>}
      footer={null}
      width={560}
      destroyOnHidden
      centered
      styles={modalStyles}
      wrapProps={{ 'data-testid': 'game-mode-selector-modal' }}
      zIndex={MODAL_ABOVE_POPOVER_Z_INDEX}
    >
      {song && (
        <div data-testid="game-mode-song" className="mb-4">
          <div className="text-text-body font-ui text-[18px]">{song.name}</div>
          <div className="text-text-faint flex items-center gap-1">
            {song.artist && (
              <>
                <div>{song.artist}</div>
                <div>·</div>
              </>
            )}
            <div className="capitalize">{song.difficulty}</div>
          </div>
        </div>
      )}
      <div className="flex flex-col gap-3 items-center">
        {GAME_MODES.map((name) => (
          <Button
            key={name}
            data-testid={`game-mode-${name}`}
            size="large"
            className="w-full"
            type={name === selectedMode ? 'primary' : 'default'}
            onClick={() => close(name)}
          >
            <div className="capitalize">{name}</div>
          </Button>
        ))}
      </div>
    </Modal>
  );

  return { open, isOpen, element };
}
