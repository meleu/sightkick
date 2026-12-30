import { DrumPart, DrumPartSource } from './drum-part';
import { Kit, PRO_KIT } from './kit';
import { Measure, Note, ParsedChart } from './types';

interface DrumPartTiming {
  resolution?: number;
  tempos?: { tick: number; beatsPerMinute: number; msTime: number }[];
}

interface DrumPartNotes extends DrumPartTiming {
  timeSignatures: DrumPartSource['timeSignatures'];
  notes: DrumPartSource['notes'];
  kit?: Kit;
}

/**
 * A Drum part in the pro Kit, at 480 ticks per beat and 120 BPM, unless told
 * otherwise. Given Notes, it notates them the way an opened Drum part does.
 */
export function makeDrumPart(notes: DrumPartNotes): DrumPart;

/** Given Measures, it uses them as they are already drawn. */
export function makeDrumPart(
  measures?: Measure[],
  timing?: DrumPartTiming,
): DrumPart;

export function makeDrumPart(
  measuresOrNotes: Measure[] | DrumPartNotes = [],
  timing: DrumPartTiming = {},
): DrumPart {
  const isNotes = !Array.isArray(measuresOrNotes);
  const {
    resolution = 480,
    tempos = [{ tick: 0, beatsPerMinute: 120, msTime: 0 }],
  } = isNotes ? measuresOrNotes : timing;

  if (isNotes) {
    return DrumPart.fromNotes({
      resolution,
      tempos: tempos as ParsedChart['tempos'],
      timeSignatures: measuresOrNotes.timeSignatures,
      kit: measuresOrNotes.kit ?? PRO_KIT,
      notes: measuresOrNotes.notes,
    });
  }

  return new DrumPart({
    resolution,
    tempos: tempos as ParsedChart['tempos'],
    measures: measuresOrNotes,
  });
}

/** A plain snare Note, unless told otherwise. */
export function snare(tick: number, overrides: Partial<Note> = {}): Note {
  return {
    tick,
    drum: 'snare',
    accent: false,
    ghost: false,
    doubleKick: false,
    flam: false,
    ...overrides,
  };
}
