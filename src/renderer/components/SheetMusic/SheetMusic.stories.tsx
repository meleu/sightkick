import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { SheetMusic } from './SheetMusic';
import { drumPartFromDsl } from './helpers';
import type { Lyric } from '../../../chart-parser/lyrics';
import {
  BELOW_STAFF,
  BelowStaff,
  SheetMusicOptions,
  StemDirection,
} from '../../../chart-parser/renderer';
import { Song } from '../../../types';
import { useSheetMusic } from '../../hooks/useSheetMusic';
import { resolveModePolicy } from '../../modes';

const STORY_SONG = {
  name: 'Parser',
  artist: '',
  charter: '',
} as unknown as Song;
const DSL = `
# quarters
res=480 ts=4/4
0 snare
480 snare
960 snare
1440 snare

# eighths
res=480
0 snare
240 snare
480 snare
720 snare
960 snare
1200 snare
1440 snare
1680 snare

# sixteenths
res=480
0 snare
120 snare
240 snare
360 snare
480 snare
600 snare
720 snare
840 snare
960 snare
1080 snare
1200 snare
1320 snare
1440 snare
1560 snare
1680 snare
1800 snare

# dotted-8 + 16
res=480
0 snare
360 snare
480 snare
840 snare
960 snare
1320 snare
1440 snare
1800 snare

# single hit (long-note limitation)
res=480
0 snare

# quarter + half rest
res=480
0 snare

# eighth rest
res=480
0 snare
720 snare

# dotted-quarter rest on strong beat
res=480
720 snare

# sixteenth rest
res=480
120 snare

# whole-measure rest
res=480

# eighth-note triplet
res=480
0 snare
160 snare
320 snare

# two 16th-triplets
res=480
0 snare
80 snare
160 snare
240 snare
320 snare
400 snare

# quintuplet
res=480
0 snare
96 snare
192 snare
288 snare
384 snare

# septuplet
res=480
0 snare
69 snare
137 snare
206 snare
274 snare
343 snare
411 snare

# twelve even
res=480
0 snare
40 snare
80 snare
120 snare
160 snare
200 snare
240 snare
280 snare
320 snare
360 snare
400 snare
440 snare

# flam (8 ticks)
res=480
0 snare
8 snare
480 snare

# drag (8 + 14 ticks)
res=480
0 snare
8 snare
14 snare
480 snare

# near-coincident kick+snare -> chord
res=480
0 kick
8 snare
480 snare

# mixed beat (16ths then 16th-triplet)
res=480
0 snare
120 snare
240 snare
320 snare
400 snare

# real off-grid fill (Spinal Tap bar 94)
res=480
160 blue
300 snare blue
450 kick snare blue
600 snare blue
750 snare blue
1280 yellow
1360 yellow
1440 yellow
1520 yellow
1640 yellow

# toms via pro-drums markers
res=480
0 snare
480 yellow:tom
960 blue:tom
1440 green:tom

# 3/4
res=480 ts=3/4
0 snare
480 snare
960 snare

# 6/8
res=480 ts=6/8
0 snare
240 snare
480 snare
720 snare
960 snare
1200 snare

# 5/4
res=480 ts=5/4
0 snare
480 snare
960 snare
1440 snare
1920 snare

# 7/8
res=480 ts=7/8
0 snare
240 snare
480 snare
720 snare
960 snare
1200 snare
1440 snare

# 2/4
res=480 ts=2/4
0 snare
480 snare

# Monomyth dense 32nd-kick beat (source tick 62880): clean 32nds drawn coarse
res=480 ts=4/4
0 kick yellow
60 kick
120 kick
240 kick
300 kick
360 kick
480 yellow
600 kick
660 kick
720 kick
840 kick
900 kick
960 kick blue
1080 snare
1320 snare
1440 kick yellow
1500 kick
1560 kick
1680 kick
1740 kick
1800 kick

res=192 ts=4/4
0 kick yellow
48 yellow
144 kick yellow
240 yellow
288 kick yellow
384 snare
432 yellow
528 kick yellow
576 kick yellow
624 yellow
672 kick yellow
720 yellow

# accents (single, beamed, full chord, partial chord)
res=480 ts=4/4
0 snare:accent
480 kick:accent snare:accent yellow:accent
960 kick snare:accent yellow
1200 snare yellow:accent
1440 snare:accent
1680 yellow:accent
`;
const NO_LYRICS: Lyric[] = [];
/** Sung on Notes, between them, closer than fits, and across a barline. */
const LYRICS: Lyric[] = [
  { tick: 0, text: 'We' },
  { tick: 480, text: 'are' },
  { tick: 720, text: 'spir-' },
  { tick: 960, text: 'it' },
  { tick: 1800, text: 'bound' },
  { tick: 1920, text: 'to' },
  { tick: 2040, text: 'this' },
  { tick: 2100, text: 'flesh' },
  { tick: 3840, text: 'Everybody' },
  { tick: 3960, text: 'everywhere' },
  { tick: 4080, text: 'altogether' },
];

function SheetHarness({
  dsl,
  stemDirection,
  belowStaff,
  lyrics,
}: {
  dsl: string;
  stemDirection: StemDirection;
  belowStaff: BelowStaff;
  lyrics: Lyric[];
}) {
  const drumPart = useMemo(() => {
    try {
      return drumPartFromDsl(dsl);
    } catch {
      return undefined;
    }
  }, [dsl]);
  const options = useMemo<SheetMusicOptions>(
    () => ({
      showBarNumbers: false,
      enableColors: true,
      showTempo: true,
      belowStaff,
      stemDirection,
    }),
    [belowStaff, stemDirection],
  );
  const { renderData, vexflowContainerRef } = useSheetMusic({
    drumPart,
    lyrics,
    options,
  });

  if (!drumPart) {
    return null;
  }

  return (
    <SheetMusic
      engine={undefined}
      songData={STORY_SONG}
      renderData={renderData}
      vexflowContainerRef={vexflowContainerRef}
      enableColors={options.enableColors}
      showReference={false}
      isDev={false}
      zoom={1}
      policy={resolveModePolicy('perform')}
      onMeasureClick={() => {}}
    />
  );
}

function Sheet({
  dsl,
  stemDirection = -1,
  belowStaff = 'nothing',
  lyrics = NO_LYRICS,
}: {
  dsl: string;
  stemDirection?: StemDirection;
  belowStaff?: BelowStaff;
  lyrics?: Lyric[];
}) {
  return (
    <div style={{ padding: 24, background: '#fff', overflow: 'auto' }}>
      <SheetHarness
        dsl={dsl}
        stemDirection={stemDirection}
        belowStaff={belowStaff}
        lyrics={lyrics}
      />
    </div>
  );
}

const meta: Meta<typeof Sheet> = {
  title: 'Song View/Sheet Music',
  component: Sheet,
  args: {
    dsl: DSL,
    stemDirection: -1,
    belowStaff: 'nothing',
  },
  argTypes: {
    belowStaff: { control: 'inline-radio', options: BELOW_STAFF },
    stemDirection: {
      control: { type: 'inline-radio', labels: { '-1': 'Down', '1': 'Up' } },
      options: [-1, 1],
    },
  },
};

export default meta;

type Story = StoryObj<typeof Sheet>;

export const Parser: Story = {};

export const Counts: Story = { args: { belowStaff: 'counts' } };

export const Lyrics: Story = {
  args: { belowStaff: 'lyrics', lyrics: LYRICS },
};
