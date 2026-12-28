import { useCallback, useId, useRef, useState } from 'react';
import { Button } from 'antd';
import { cn } from '../../cn';
import type {
  FlamConversionBlocker,
  Tom2ConversionBlocker,
} from '../../services/edit-session';
import { PopupMenu, popupMenuItemClass } from './PopupMenu';

/** What the item converting tom 1 + snare says when it is blocked. */
const FLAM_CONVERSION_BLOCKER_REASONS: Record<FlamConversionBlocker, string> = {
  'no-tom1': 'This Chart has no tom 1',
  'ambiguous-tom1': "This Chart doesn't tell tom 1 from hihat",
  'no-pairs': 'No tom 1 + snare to convert',
};
/** What the item converting tom 2 says when it is blocked. */
const TOM2_CONVERSION_BLOCKER_REASONS: Record<Tom2ConversionBlocker, string> = {
  'no-tom1': 'This Chart has no tom 1',
  'ambiguous-tom2': "This Chart doesn't tell tom 2 from ride",
  'no-tom2': 'No tom 2 to convert',
  'lane-taken': 'Every tom 2 is at the same moment as a crash or tom 3',
};

interface ConvertMenuItemProps {
  testId: string;
  label: string;
  /** Why it can't be picked, or undefined when it can. */
  blockedReason: string | undefined;
  onPick(): void;
}

/**
 * One conversion. A blocked one still takes focus, so that its reason can be
 * reached with the keyboard too.
 */
function ConvertMenuItem({
  testId,
  label,
  blockedReason,
  onPick,
}: ConvertMenuItemProps) {
  const reasonId = useId();
  const isBlocked = blockedReason !== undefined;

  return (
    <button
      type="button"
      role="menuitem"
      data-testid={testId}
      aria-label={label}
      aria-disabled={isBlocked}
      aria-describedby={isBlocked ? reasonId : undefined}
      className={cn(popupMenuItemClass, isBlocked && 'cursor-default')}
      onClick={isBlocked ? undefined : onPick}
    >
      <span className={cn('block', isBlocked && 'opacity-40')}>{label}</span>
      {isBlocked && (
        <span id={reasonId} className="block text-text-muted">
          {blockedReason}
        </span>
      )}
    </button>
  );
}

interface Props {
  /** Asks to turn every tom 1 + snare pair of the Drum part into a Flam. */
  onConvertTomSnarePairsToFlams(): void;
  /** Why the pairs can't be converted, or undefined when they can. */
  flamConversionBlocker: FlamConversionBlocker | undefined;
  /** Asks to move every tom 2 of the Drum part to tom 3. */
  onConvertTom2ToTom3(): void;
  /** Why the tom 2 Notes can't be converted, or undefined when they can. */
  tom2ConversionBlocker: Tom2ConversionBlocker | undefined;
}

/** A button that opens a menu of the conversions of the whole Drum part. */
export function ConvertMenu({
  onConvertTomSnarePairsToFlams,
  flamConversionBlocker,
  onConvertTom2ToTom3,
  tom2ConversionBlocker,
}: Props) {
  const openerRef = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<{ x: number; y: number }>();
  const close = useCallback((returnFocus: boolean) => {
    if (returnFocus) {
      openerRef.current?.focus();
    }

    setPosition(undefined);
  }, []);
  const pick = (convert: () => void) => () => {
    close(true);
    convert();
  };

  return (
    <>
      <Button
        ref={openerRef}
        size="small"
        data-testid="grid-convert"
        aria-haspopup="menu"
        aria-expanded={position !== undefined}
        onClick={(event) => {
          const { left, bottom } = event.currentTarget.getBoundingClientRect();

          setPosition({ x: left, y: bottom });
        }}
      >
        Convert
      </Button>
      {position && (
        <PopupMenu
          label="Convert"
          {...position}
          openerRef={openerRef}
          onClose={close}
        >
          <ConvertMenuItem
            testId="grid-convert-to-flams"
            label="Tom 1 + snare to Flam"
            blockedReason={
              flamConversionBlocker &&
              FLAM_CONVERSION_BLOCKER_REASONS[flamConversionBlocker]
            }
            onPick={pick(onConvertTomSnarePairsToFlams)}
          />
          <ConvertMenuItem
            testId="grid-convert-tom2-to-tom3"
            label="Tom 2 to tom 3"
            blockedReason={
              tom2ConversionBlocker &&
              TOM2_CONVERSION_BLOCKER_REASONS[tom2ConversionBlocker]
            }
            onPick={pick(onConvertTom2ToTom3)}
          />
        </PopupMenu>
      )}
    </>
  );
}
