import { DrumPart, DrumPartSource } from './drum-part';
import { kitFor } from './kit';
import { Measure, ParsedChart } from './types';

interface DrumPartTiming {
  resolution?: number;
  tempos?: { tick: number; beatsPerMinute: number; msTime: number }[];
}

interface DrumPartNotes extends DrumPartTiming {
  timeSignatures: DrumPartSource['timeSignatures'];
  notes: DrumPartSource['notes'];
}

/**
 * A Drum part at 480 ticks per beat and 120 BPM, in the pro Kit. Given Notes,
 * it notates them the way an opened Drum part does. Given Measures, it uses
 * them as they are already drawn.
 */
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
      kit: kitFor({ proDrums: true, fiveLaneDrums: false }),
      notes: measuresOrNotes.notes,
    });
  }

  return new DrumPart({
    resolution,
    tempos: tempos as ParsedChart['tempos'],
    measures: measuresOrNotes,
  });
}
