import { describe, expect, it } from 'vitest';
import { parsePlayerDataFile } from './playerDataFile';

const NOTE = {
  tick: 0,
  drum: 'snare',
  accent: false,
  ghost: false,
  doubleKick: false,
  flam: false,
};
const PART = {
  fingerprint: {
    chartHash: 'a'.repeat(64),
    proDrums: true,
    fiveLaneDrums: false,
  },
  measures: { 0: [NOTE], 12: [] },
};
const SONG = {
  name: 'Roxanne',
  artist: 'The Police',
  liked: true,
  editedDrumParts: { expert: PART },
};
const fileWith = (song: unknown) => ({
  format: 'sightkick-player-data',
  version: 1,
  songs: { valid: SONG, other: song },
});
const withPart = (change: object) =>
  fileWith({ ...SONG, editedDrumParts: { expert: { ...PART, ...change } } });
const withNote = (change: object) =>
  withPart({ measures: { 0: [NOTE, { ...NOTE, ...change }] } });
const parse = (file: unknown) => parsePlayerDataFile(JSON.stringify(file));

describe('parsePlayerDataFile', () => {
  it('reads a valid file', () => {
    const file = fileWith({ name: '', artist: '' });

    expect(parse(file)).toEqual(file);
  });

  it.each([
    ['null', null],
    ['a list', []],
    ['JSON of something else', { songs: {} }],
  ])('rejects %s as not being Player data', (_, file) => {
    expect(() => parse(file)).toThrow("isn't a SightKick Player data file");
  });

  it('rejects text that is not JSON', () => {
    expect(() => parsePlayerDataFile('{')).toThrow(
      "isn't a SightKick Player data file",
    );
  });

  it.each([2, '1', undefined])('rejects format version %s', (version) => {
    expect(() => parse({ ...fileWith(SONG), version })).toThrow(
      'another version of SightKick',
    );
  });

  it.each([
    ['a list of Songs', { ...fileWith(SONG), songs: [] }],
    ['a Song that is null', fileWith(null)],
    ['a Song without a name', fileWith({ ...SONG, name: undefined })],
    ['a like that is not true', fileWith({ ...SONG, liked: 'yes' })],
    [
      'an unknown Difficulty',
      fileWith({ ...SONG, editedDrumParts: { brutal: PART } }),
    ],
    ['no fingerprint', withPart({ fingerprint: undefined })],
    [
      'an invalid chart hash',
      withPart({ fingerprint: { ...PART.fingerprint, chartHash: 'abc' } }),
    ],
    [
      'no Kit flags',
      withPart({ fingerprint: { chartHash: PART.fingerprint.chartHash } }),
    ],
    ['edits of no Measure', withPart({ measures: {} })],
    ['a Measure without a number', withPart({ measures: { first: [] } })],
    ['a Measure that is not Notes', withPart({ measures: { 0: 'kick' } })],
    ['a negative tick', withNote({ tick: -1 })],
    ['a tick that is text', withNote({ tick: '0' })],
    ['an unknown Drum', withNote({ drum: 'cowbell' })],
    ['a Note without an accent flag', withNote({ accent: undefined })],
    ['a double kick on the snare', withNote({ doubleKick: true })],
  ])('rejects a file with %s as damaged', (_, file) => {
    expect(() => parse(file)).toThrow('This file is damaged');
  });
});
