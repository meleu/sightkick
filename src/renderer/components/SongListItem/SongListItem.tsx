import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faHeart as faHeartSolid,
  faDownload,
  faSpinner,
  faCheck,
} from '@fortawesome/free-solid-svg-icons';
import { faHeart } from '@fortawesome/free-regular-svg-icons';
import appIcon from '../../../../assets/icon.png';
import { Song } from '../../../types';
import { cn } from '../../cn';
import { Button, Tooltip } from 'antd';
import { useMemo } from 'react';
import { SongMenu } from '../SongMenu';
import { Stars } from '../Stars';
import { IconButton } from '../IconButton';
import { Difficulty } from 'scan-chart';
import { calculateAccuracy, getStarRating } from '../../../scoring';
import { DifficultyRing } from './DifficultyRing';
import { OnlineSong } from '../../types';
import { useCapabilities } from '../../context/CapabilitiesContext';
import { useSongFileUrl } from '../../context/SongFilesContext';
import { drumPartToPlay, EditedState } from '../../../drumPartToPlay';

const EDITED_BADGES: Record<EditedState, { label: string; className: string }> =
  {
    current: { label: 'Edited', className: 'text-accent-text' },
    outdated: { label: 'Edited (outdated)', className: 'text-text-dim' },
  };

export interface SongListItemProps {
  songData: Song | OnlineSong;
  onLikeChange: (id: string, liked: boolean) => void;
  onDownload: (id: string) => void;
  onClick: () => void;
  onSplit: (id: string) => void;
  onRemoveDownload: (id: string) => void;
  downloading?: boolean;
  difficulty: Difficulty;
  splitting: boolean;
  downloaded?: boolean;
  downloadingDisabled: boolean;
  focused?: boolean;
  onCharterClick?: (charter: string) => void;
  onArtistClick?: (artist: string) => void;
}

export function SongListItem({
  songData,
  onLikeChange,
  onDownload,
  onClick,
  downloading,
  downloaded,
  difficulty,
  splitting,
  onSplit,
  onRemoveDownload,
  downloadingDisabled,
  focused,
  onCharterClick,
  onArtistClick,
}: SongListItemProps) {
  const { highScores } = useCapabilities();
  const local = 'source' in songData ? undefined : songData;
  const storedCover = useSongFileUrl(local?.albumCover);
  const { id, name, artist, charter, drumDifficulty } = songData;
  const albumCover = local ? storedCover : songData.albumCover;
  const charterName = useMemo(
    () => (charter ? charter.replace(/<\S+?>/g, '') : ''),
    [charter],
  );
  const artistName = useMemo(
    () => (artist ? artist.replace(/<\S+?>/g, '') : ''),
    [artist],
  );
  const { edited, highScore } = local
    ? drumPartToPlay(local, difficulty)
    : { edited: undefined, highScore: undefined };
  const score = useMemo(
    () =>
      highScore
        ? {
            starRating: getStarRating(highScore),
            accuracy: calculateAccuracy(highScore),
          }
        : null,
    [highScore],
  );
  const indicator = useMemo(() => {
    if (local) {
      return (
        <div className="flex flex-col gap-2 items-center h-full">
          <SongMenu
            dir={local.dir}
            canSplit={(local.audio?.length ?? 0) === 1}
            splitting={splitting}
            onSplit={() => onSplit(id)}
            onRemoveDownload={() => onRemoveDownload(id)}
          />

          <IconButton
            data-testid="like-toggle"
            type={local.liked ? 'primary' : 'default'}
            className="mt-auto"
            icon={local.liked ? faHeartSolid : faHeart}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onLikeChange(id, !local.liked);
            }}
          />
        </div>
      );
    }

    if (!downloading && !downloaded) {
      const button = (
        <Button
          icon={<FontAwesomeIcon icon={faDownload} />}
          disabled={downloadingDisabled}
          data-testid="download-button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDownload(id);
          }}
        />
      );

      return downloadingDisabled ? (
        <Tooltip
          title="To enable download, select library folder"
          placement="left"
        >
          {button}
        </Tooltip>
      ) : (
        button
      );
    }

    return (
      <FontAwesomeIcon
        className={cn(downloading ? 'text-text-dim' : 'text-accent', 'px-1.5')}
        size="xl"
        icon={downloading ? faSpinner : faCheck}
        spin={downloading}
        data-testid={
          downloading ? 'downloading-indicator' : 'downloaded-indicator'
        }
      />
    );
  }, [
    downloading,
    downloaded,
    onDownload,
    id,
    local,
    onLikeChange,
    downloadingDisabled,
    onSplit,
    onRemoveDownload,
    splitting,
  ]);

  return (
    <div className="relative inline-flex w-full">
      <div
        onClick={onClick}
        data-testid={`song-item-${id}`}
        data-focused={focused ? 'true' : undefined}
        className={cn(
          'flex max-sm:flex-wrap max-sm:gap-y-2 border border-border-soft grow min-w-0 no-underline bg-surface rounded-[11px] transition-all duration-100 ease-in-out cursor-default p-2',
          {
            'hover:bg-accent-soft-bg hover:border-accent-soft-border cursor-pointer':
              Boolean(local),
            'bg-accent-soft-bg border-accent-soft-border outline-2 outline-accent':
              focused,
          },
        )}
      >
        <div className="flex items-center min-w-0 max-sm:basis-full">
          <img
            data-testid="album-cover"
            src={albumCover ?? appIcon}
            onError={(e) => {
              e.currentTarget.src = appIcon;
            }}
            className="h-15 w-auto object-contain aspect-square rounded-lg shadow-frame"
          />

          <div className="ml-2 min-w-0">
            <div className="text-[18px] font-bold mb-1 text-text-body font-display">
              {name}
            </div>
            {artistName ? (
              <button
                type="button"
                data-testid="artist-link"
                title={`Search songs by ${artistName}`}
                className="max-w-full truncate border-0 bg-transparent p-0 text-left font-ui text-sm text-text-muted cursor-pointer hover:text-accent hover:underline"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onArtistClick?.(artistName);
                }}
              >
                {artistName}
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex ml-auto shrink-0 items-center gap-5 max-sm:gap-4">
          {charterName && (
            <div className="flex items-end flex-col">
              <div className="text-text-dim text-xs">charter</div>
              <button
                type="button"
                data-testid="charter-link"
                title={`Search charts by ${charterName}`}
                className="mt-1 max-w-40 truncate border-0 bg-transparent p-0 text-left text-sm text-text-muted cursor-pointer hover:text-accent hover:underline"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onCharterClick?.(charterName);
                }}
              >
                {charterName}
              </button>
            </div>
          )}

          {local && (
            <div className="flex flex-col gap-1 items-center">
              <div className="text-xs text-text-dim">{difficulty}</div>

              {highScores && (
                <Stars
                  rating={score ? score.starRating : 0}
                  perfect={Boolean(score && score.accuracy === 1)}
                  size="xs"
                  className="gap-1"
                />
              )}

              {edited && (
                <div
                  data-testid="edited-badge"
                  className={cn('text-xs', EDITED_BADGES[edited].className)}
                >
                  {EDITED_BADGES[edited].label}
                </div>
              )}
            </div>
          )}

          <DifficultyRing value={drumDifficulty} />

          {indicator}
        </div>
      </div>
    </div>
  );
}
