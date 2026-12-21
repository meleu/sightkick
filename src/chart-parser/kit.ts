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

/** One of the colours a Chart writes Notes in. See GLOSSARY.md. */
export type Lane = 'kick' | 'snare' | 'yellow' | 'blue' | 'orange' | 'green';

/** How scan-chart writes a Note: a note type plus flags. */
export type ChartNoteCode = Pick<NoteEvent, 'type' | 'flags'>;

/** The Drums a Drum part can write, and how scan-chart writes each of them. */
export interface Kit {
  /** The Drum scan-chart's code is written for, or null when this Kit can't write it. */
  drumOf(code: ChartNoteCode): Drum | null;
  /** The code that writes `drum`, or null when the Drum isn't in this Kit. */
  codeFor(drum: Drum): ChartNoteCode | null;
  /** The Lane `drum` is written in, or null when the Drum isn't in this Kit. */
  laneOf(drum: Drum): Lane | null;
  /** The other Drums of this Kit written in the Lane of `drum`. */
  drumsSharingLane(drum: Drum): Drum[];
}

const LANE_BY_TYPE: Partial<Record<ChartNoteCode['type'], Lane>> = {
  [noteTypes.kick]: 'kick',
  [noteTypes.redDrum]: 'snare',
  [noteTypes.yellowDrum]: 'yellow',
  [noteTypes.blueDrum]: 'blue',
  [noteTypes.greenDrum]: 'green',
};
const { cymbal, tom } = noteFlags;

/** A note type, and whether it is flagged as a cymbal. */
type Reading = [type: ChartNoteCode['type'], isCymbal: boolean];

function readingKey([type, isCymbal]: Reading): string {
  return `${type}:${isCymbal}`;
}

function readingOf({ type, flags }: ChartNoteCode): Reading {
  return [type, (flags & cymbal) !== 0];
}

/**
 * A Kit that writes each Drum with its code, and reads each code back to its
 * Drum. `alsoReads` lists the other readings that fall on a Drum of the Kit.
 * A Drum's Lane follows its note type, unless `lanes` gives one for its reading.
 */
function makeKit(
  codes: Partial<Record<Drum, ChartNoteCode>>,
  alsoReads: [Reading, Drum][] = [],
  lanes: [Reading, Lane][] = [],
): Kit {
  const drums = new Map<string, Drum>(
    alsoReads.map(([r, d]) => [readingKey(r), d]),
  );
  const laneByReading = new Map<string, Lane>(
    lanes.map(([r, l]) => [readingKey(r), l]),
  );

  DRUMS.forEach((drum) => {
    const code = codes[drum];

    if (code) {
      drums.set(readingKey(readingOf(code)), drum);
    }
  });

  const laneOf = (drum: Drum): Lane | null => {
    const code = codes[drum];

    return code
      ? laneByReading.get(readingKey(readingOf(code))) ??
          LANE_BY_TYPE[code.type] ??
          null
      : null;
  };

  return {
    drumOf: (code) => drums.get(readingKey(readingOf(code))) ?? null,
    codeFor: (drum) => codes[drum] ?? null,
    laneOf,
    drumsSharingLane: (drum) => {
      const lane = laneOf(drum);

      return lane === null
        ? []
        : DRUMS.filter((other) => other !== drum && laneOf(other) === lane);
    },
  };
}

const NON_PRO_CODES = {
  kick: { type: noteTypes.kick, flags: noteFlags.none },
  snare: { type: noteTypes.redDrum, flags: tom },
  tom1: { type: noteTypes.yellowDrum, flags: tom },
  tom2: { type: noteTypes.blueDrum, flags: tom },
  tom3: { type: noteTypes.greenDrum, flags: tom },
} satisfies Partial<Record<Drum, ChartNoteCode>>;
const HIHAT: ChartNoteCode = { type: noteTypes.yellowDrum, flags: cymbal };
const CRASH: ChartNoteCode = { type: noteTypes.greenDrum, flags: cymbal };

/** The Kit of a Chart with pro drums: every Drum. */
export const PRO_KIT = makeKit({
  ...NON_PRO_CODES,
  hihat: HIHAT,
  ride: { type: noteTypes.blueDrum, flags: cymbal },
  crash: CRASH,
});

/** Without pro drums every Drum but the kick and snare is a tom, so a cymbal Note has no Drum. */
const NON_PRO_KIT = makeKit(NON_PRO_CODES);
/**
 * A five-lane Chart always plays its yellow lane on the hihat and its blue lane
 * on tom2, so it has no ride and no tom1. scan-chart writes its orange lane
 * (the crash) as a green cymbal and its green lane (tom3) as a green tom, or
 * as a blue tom when orange is hit at the same moment, so the crash is put
 * back in orange.
 */
const FIVE_LANE_KIT = makeKit(
  {
    kick: NON_PRO_CODES.kick,
    snare: NON_PRO_CODES.snare,
    hihat: HIHAT,
    crash: CRASH,
    tom2: NON_PRO_CODES.tom2,
    tom3: NON_PRO_CODES.tom3,
  },
  [
    [[noteTypes.yellowDrum, false], 'hihat'],
    [[noteTypes.blueDrum, true], 'tom2'],
  ],
  [[[noteTypes.greenDrum, true], 'orange']],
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
 * The Kit for a parsed Chart. Five-lane follows the setting. Pro drums follow
 * the drum type scan-chart worked out, which is the pro-drums setting or what
 * it detected in the Chart. Without a drum type, as in a Chart built in a test,
 * cymbal flags are read as written, like a pro Chart.
 */
export function kitForChart(
  chart: { drumType?: DrumType | null },
  fiveLaneDrums: boolean,
): Kit {
  return kitFor({
    proDrums: chart.drumType !== drumTypes.fourLane,
    fiveLaneDrums,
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

/** How high `key` sits on the staff: one per line or space, higher is up. */
export function staffHeight(key: string): number {
  const [letter, octave] = key.split('/');

  return Number(octave) * 7 + 'cdefgab'.indexOf(letter);
}

/** Every Drum, top to bottom in the order they sit on the staff. */
export const DRUMS_ON_STAFF: readonly Drum[] = [...DRUMS].sort(
  (a, b) => staffHeight(KEYS[b]) - staffHeight(KEYS[a]),
);

/**
 * The notation key a Note for `drum` is drawn on. A double kick is a kick Note
 * drawn on its own key.
 */
export function notationKey(drum: Drum, doubleKick = false): string {
  return drum === 'kick' && doubleKick ? DOUBLE_KICK_KEY : KEYS[drum];
}

const DRUM_BY_KEY = new Map<string, Drum>([
  ...DRUMS.map((drum): [string, Drum] => [KEYS[drum], drum]),
  [DOUBLE_KICK_KEY, 'kick'],
]);

/** The Drum drawn on a notation key, if any. */
export function drumForKey(key: string): Drum | undefined {
  return DRUM_BY_KEY.get(key);
}
