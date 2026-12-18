import {
  drumTypes,
  noteFlags,
  noteTypes,
  type DrumType,
  type NoteEvent,
} from 'scan-chart';

/** Every Drum a Note can be written for. See GLOSSARY.md. */
export const DRUMS = [
  'kick',
  'snare',
  'hihat',
  'ride',
  'crash',
  'tom1',
  'tom2',
  'tom3',
] as const;

export type Drum = (typeof DRUMS)[number];

/** A Note as scan-chart writes it: a note type plus flags. */
export type KitNote = Pick<NoteEvent, 'type' | 'flags'>;

/** The Drums a Drum part can write, and how they read from and write to scan-chart Notes. */
export interface Kit {
  readonly drums: readonly Drum[];
  /** The Drum a Note is written for, or null when this Kit can't write it. */
  drumOf(note: KitNote): Drum | null;
  /** The Note that writes `drum`, or null when the Drum isn't in this Kit. */
  noteFor(drum: Drum): KitNote | null;
}

const { cymbal, tom } = noteFlags;

/** Reads the Drum from a Note's type and whether it is flagged as a cymbal. */
type DrumReader = (type: KitNote['type'], isCymbal: boolean) => Drum | null;

function makeKit(read: DrumReader, notes: Partial<Record<Drum, KitNote>>): Kit {
  return {
    drums: DRUMS.filter((drum) => notes[drum] !== undefined),
    drumOf: ({ type, flags }) => read(type, (flags & cymbal) !== 0),
    noteFor: (drum) => notes[drum] ?? null,
  };
}

const KICK: KitNote = { type: noteTypes.kick, flags: noteFlags.none };
const SNARE: KitNote = { type: noteTypes.redDrum, flags: tom };
const TOMS = {
  tom1: { type: noteTypes.yellowDrum, flags: tom },
  tom2: { type: noteTypes.blueDrum, flags: tom },
  tom3: { type: noteTypes.greenDrum, flags: tom },
} satisfies Partial<Record<Drum, KitNote>>;
const PRO_KIT = makeKit(
  (type, isCymbal) => {
    switch (type) {
      case noteTypes.kick:
        return 'kick';

      case noteTypes.redDrum:
        return 'snare';

      case noteTypes.yellowDrum:
        return isCymbal ? 'hihat' : 'tom1';

      case noteTypes.blueDrum:
        return isCymbal ? 'ride' : 'tom2';

      case noteTypes.greenDrum:
        return isCymbal ? 'crash' : 'tom3';

      default:
        return null;
    }
  },
  {
    kick: KICK,
    snare: SNARE,
    hihat: { type: noteTypes.yellowDrum, flags: cymbal },
    ride: { type: noteTypes.blueDrum, flags: cymbal },
    crash: { type: noteTypes.greenDrum, flags: cymbal },
    ...TOMS,
  },
);
/** Without pro drums every Drum but the kick and snare is a tom, so a cymbal Note has no Drum. */
const NON_PRO_KIT = makeKit(
  (type, isCymbal) => {
    switch (type) {
      case noteTypes.kick:
        return 'kick';

      case noteTypes.redDrum:
        return 'snare';

      case noteTypes.yellowDrum:
        return isCymbal ? null : 'tom1';

      case noteTypes.blueDrum:
        return isCymbal ? null : 'tom2';

      case noteTypes.greenDrum:
        return isCymbal ? null : 'tom3';

      default:
        return null;
    }
  },
  { kick: KICK, snare: SNARE, ...TOMS },
);
/**
 * A five-lane Chart always plays its yellow lane on the hihat and its blue lane
 * on tom2, so it has no ride and no tom1.
 */
const FIVE_LANE_KIT = makeKit(
  (type, isCymbal) => {
    switch (type) {
      case noteTypes.kick:
        return 'kick';

      case noteTypes.redDrum:
        return 'snare';

      case noteTypes.yellowDrum:
        return 'hihat';

      case noteTypes.blueDrum:
        return 'tom2';

      case noteTypes.greenDrum:
        return isCymbal ? 'crash' : 'tom3';

      default:
        return null;
    }
  },
  {
    kick: KICK,
    snare: SNARE,
    hihat: { type: noteTypes.yellowDrum, flags: cymbal },
    crash: { type: noteTypes.greenDrum, flags: cymbal },
    tom2: TOMS.tom2,
    tom3: TOMS.tom3,
  },
);

/** The Kit for a Chart made with these settings. Five-lane wins over pro drums. */
export function kitFor({
  proDrums,
  fiveLaneDrums,
}: {
  proDrums: boolean;
  fiveLaneDrums: boolean;
}): Kit {
  if (fiveLaneDrums) {
    return FIVE_LANE_KIT;
  }

  return proDrums ? PRO_KIT : NON_PRO_KIT;
}

/**
 * The Kit for a parsed Chart. scan-chart has already worked out its drum type
 * from the pro-drums and five-lane settings, or from the Chart itself when they
 * are off. A Chart with no drum type, such as one built in a test, reads its
 * cymbal flags as a pro Chart would.
 */
export function kitForChart(
  chart: { drumType?: DrumType | null },
  fiveLaneDrums: boolean,
): Kit {
  return kitFor({
    proDrums: chart.drumType !== drumTypes.fourLane,
    fiveLaneDrums: fiveLaneDrums || chart.drumType === drumTypes.fiveLane,
  });
}

const KEYS: Record<Drum, string> = {
  kick: 'f/4',
  snare: 'c/5',
  hihat: 'g/5/x2',
  ride: 'f/5/x2',
  crash: 'a/5/x2',
  tom1: 'e/5',
  tom2: 'd/5',
  tom3: 'a/4',
};
const DOUBLE_KICK_KEY = 'e/4';

/**
 * The notation key a Note for `drum` is drawn on. A double kick is a kick Note
 * drawn on its own key.
 */
export function notationKey(
  drum: Drum,
  flags: number = noteFlags.none,
): string {
  if (drum === 'kick' && flags & noteFlags.doubleKick) {
    return DOUBLE_KICK_KEY;
  }

  return KEYS[drum];
}

const DRUM_BY_KEY = new Map<string, Drum>([
  ...DRUMS.map((drum): [string, Drum] => [KEYS[drum], drum]),
  [DOUBLE_KICK_KEY, 'kick'],
]);

/** The Drum drawn on a notation key, if any. */
export function drumForKey(key: string): Drum | undefined {
  return DRUM_BY_KEY.get(key);
}
