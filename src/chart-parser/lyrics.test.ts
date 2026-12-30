import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { MidiEvent, writeMidi } from 'midi-file';
import { readLyrics } from './lyrics';

const fixture = (name: string) =>
  fs.readFileSync(path.join(__dirname, '__fixtures__', 'charts', name));

/** A `.chart` file with these lines in its `[Events]`. */
function chartFile(...events: string[]) {
  return new TextEncoder().encode(
    [
      '[Song]',
      '{',
      '  Resolution = 480',
      '}',
      '[Events]',
      '{',
      ...events.map((event) => `  ${event}`),
      '}',
      '[ExpertDrums]',
      '{',
      '  0 = N 1 0',
      '  960 = E "lyric elsewhere"',
      '}',
    ].join('\r\n'),
  );
}

type TextEvent = [
  deltaTime: number,
  type: 'lyrics' | 'text',
  text: string | number[],
];

/** The bytes of a text as `midi-file` holds them: one per character. */
const asBytes = (text: string | number[]) =>
  String.fromCharCode(
    ...(typeof text === 'string' ? new TextEncoder().encode(text) : text),
  );

/** A `.mid` file with these events in each of its tracks. */
function midiFile(tracks: Record<string, TextEvent[]>) {
  return Uint8Array.from(
    writeMidi({
      header: {
        format: 1,
        numTracks: Object.keys(tracks).length,
        ticksPerBeat: 480,
      },
      tracks: Object.entries(tracks).map(([name, events]): MidiEvent[] => [
        { deltaTime: 0, meta: true, type: 'trackName', text: name },
        ...events.map(
          ([deltaTime, type, text]): MidiEvent => ({
            deltaTime,
            meta: true,
            type,
            text: asBytes(text),
          }),
        ),
        { deltaTime: 0, meta: true, type: 'endOfTrack' },
      ]),
    }),
  );
}

describe('reading the Lyrics of a .chart', () => {
  it('reads each syllable with its tick, only from the events', () => {
    expect(
      readLyrics(
        chartFile(
          '0 = E "section Verse"',
          '480 = E "phrase_start"',
          '480 = E "lyric We"',
          '960 = E "lyric are"',
          '1440 = E "phrase_end"',
        ),
        'chart',
      ),
    ).toEqual([
      { tick: 480, text: 'We' },
      { tick: 960, text: 'are' },
    ]);
  });

  it('keeps quotes and brackets inside the text', () => {
    expect(
      readLyrics(
        chartFile('0 = E "lyric "Hey" he said"', '480 = E "lyric [oh] }"'),
        'chart',
      ).map(({ text }) => text),
    ).toEqual(['"Hey" he said', '[oh] }']);
  });

  it('puts them in the order they are sung', () => {
    expect(
      readLyrics(
        chartFile('960 = E "lyric two"', '480 = E "lyric one"'),
        'chart',
      ).map(({ text }) => text),
    ).toEqual(['one', 'two']);
  });

  it('reads UTF-16', () => {
    const text = '\uFEFF[Events]\n{\n  480 = E "lyric né"\n}\n';

    expect(readLyrics(Buffer.from(text, 'utf16le'), 'chart')).toEqual([
      { tick: 480, text: 'né' },
    ]);
  });

  it('reads a real Chart', () => {
    const lyrics = readLyrics(fixture('pneuma.chart'), 'chart');

    expect(lyrics.slice(0, 4)).toEqual([
      { tick: 120420, text: 'We' },
      { tick: 120900, text: 'are' },
      { tick: 123780, text: 'spir-' },
      { tick: 124260, text: 'it' },
    ]);
  });

  it('keeps text that is not sung as it is written', () => {
    const texts = readLyrics(fixture('rudimental-ritual.chart'), 'chart').map(
      ({ text }) => text,
    );

    expect(texts).toContain('Drag Paradiddle No. 1');
  });
});

describe('reading the Lyrics of a .mid', () => {
  it('reads both kinds of text event, with ticks from the start', () => {
    expect(
      readLyrics(
        midiFile({
          'PART VOCALS': [
            [480, 'lyrics', 'We'],
            [480, 'text', 'are'],
          ],
        }),
        'mid',
      ),
    ).toEqual([
      { tick: 480, text: 'We' },
      { tick: 960, text: 'are' },
    ]);
  });

  it('skips animation cues, which are in square brackets', () => {
    expect(
      readLyrics(
        midiFile({
          'PART VOCALS': [
            [0, 'text', '[idle]'],
            [480, 'text', 'We'],
          ],
        }),
        'mid',
      ),
    ).toEqual([{ tick: 480, text: 'We' }]);
  });

  it('ignores the harmonies and every other track', () => {
    expect(
      readLyrics(
        midiFile({
          EVENTS: [[0, 'text', 'crowd']],
          HARM1: [[0, 'lyrics', 'Ooh']],
          'PART VOCALS': [[0, 'lyrics', 'We']],
          HARM2: [[0, 'lyrics', 'Aah']],
        }),
        'mid',
      ),
    ).toEqual([{ tick: 0, text: 'We' }]);
  });

  it('reads text in UTF-8, or in Latin-1 when it is not valid UTF-8', () => {
    expect(
      readLyrics(
        midiFile({
          'PART VOCALS': [
            [0, 'lyrics', 'it’s'],
            [480, 'lyrics', [0x6e, 0xe9]],
          ],
        }),
        'mid',
      ).map(({ text }) => text),
    ).toEqual(['it’s', 'né']);
  });

  it('reads a real Chart', () => {
    const lyrics = readLyrics(fixture('livin-on-a-prayer.mid'), 'mid');

    // 430 events, less 19 animation cues and 63 slides.
    expect(lyrics).toHaveLength(348);
    expect(lyrics.filter(({ text }) => /[[\]#+]/.test(text))).toEqual([]);
  });
});

describe('cleaning the text', () => {
  const shown = (raw: string) =>
    readLyrics(chartFile(`0 = E "lyric ${raw}"`), 'chart').map(
      ({ text }) => text,
    );

  it.each([
    ['Ah#', 'Ah'],
    ['up-#', 'up-'],
    ['Ah^', 'Ah'],
    ['Ah*', 'Ah'],
    ['Ah%', 'Ah'],
    ['Ah$', 'Ah'],
    ['Ah§', 'Ah'],
    ['<sub><i>Hey</i>', 'Hey'],
    ['<color=#ff0000>Hey', 'Hey'],
    ['time=', 'time-'],
    ['to_lose', 'to lose'],
    ['spir-', 'spir-'],
    ['it', 'it'],
    ['(R L) x2 + 1 <3', '(R L) x2 + 1 <3'],
  ])('shows %s as %s', (raw, text) => {
    expect(shown(raw)).toEqual([text]);
  });

  it.each(['+', '+#', '+$', '+-', '#', '<i></i>', ' '])(
    'leaves out %s, which has nothing to read',
    (raw) => {
      expect(shown(raw)).toEqual([]);
    },
  );
});

describe('a Chart with no Lyrics to read', () => {
  it.each([
    ['a .chart without any', fixture('monomyth.chart'), 'chart'],
    ['a .chart without events', new TextEncoder().encode('[Song]'), 'chart'],
    ['a .mid without vocals', midiFile({ 'PART DRUMS': [] }), 'mid'],
    ['a file that is not MIDI', new TextEncoder().encode('[Song]'), 'mid'],
    ['an empty file', new Uint8Array(), 'mid'],
  ] as const)('has none in %s', (_, fileData, format) => {
    expect(readLyrics(fileData, format)).toEqual([]);
  });
});
