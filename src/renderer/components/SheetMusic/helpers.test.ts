import { describe, it, expect } from 'vitest';
import { DrumPart } from '../../../chart-parser/drum-part';
import { parseDsl, drumPartFromDsl, serializeMeasureToDsl } from './helpers';

function keysOf(part: DrumPart): string[] {
  return part.measures.flatMap((m) =>
    m.notes.filter((n) => !n.isRest).flatMap((n) => n.notes),
  );
}

describe('parseDsl', () => {
  it('reads resolution, time signature, and cells; ignores comments', () => {
    const blocks = parseDsl(`
# a labelled block
res=192 ts=3/4
0 kick snare
64 yellow:tom
`);

    expect(blocks).toEqual([
      {
        resolution: 192,
        timeSig: [3, 4],
        hits: [
          {
            tick: 0,
            cells: [
              { lane: 'kick', tom: false },
              { lane: 'snare', tom: false },
            ],
          },
          { tick: 64, cells: [{ lane: 'yellow', tom: true }] },
        ],
      },
    ]);
  });

  it('throws when a block has no resolution', () => {
    expect(() => parseDsl('ts=4/4\n0 snare')).toThrow(/missing res=/);
  });
});

describe('drumPartFromDsl', () => {
  it('scales every block to the lcm of resolutions', () => {
    const part = drumPartFromDsl(`
res=192 ts=4/4
16 snare

res=480 ts=4/4
0 snare
`);

    expect(part.measures[0].endTick).toBe(960 * 4);
    expect(part.notesIn(0).map((n) => n.tick)).toEqual([80]);
    expect(part.notesIn(1).map((n) => n.tick)).toEqual([960 * 4]);
  });

  it('reads a bare cymbal lane as a cymbal and :tom as a tom', () => {
    const cymbal = drumPartFromDsl('res=480 ts=4/4\n0 yellow');
    const tomHit = drumPartFromDsl('res=480 ts=4/4\n0 yellow:tom');

    expect(cymbal.notesIn(0)).toEqual([
      expect.objectContaining({ drum: 'hihat' }),
    ]);
    expect(keysOf(cymbal)).toContain('g/5/x2');
    expect(tomHit.notesIn(0)).toEqual([
      expect.objectContaining({ drum: 'tom1' }),
    ]);
    expect(keysOf(tomHit)).toContain('e/5');
  });

  it('reads accents', () => {
    const part = drumPartFromDsl('res=480 ts=4/4\n0 snare:accent');

    expect(part.notesIn(0)).toEqual([
      expect.objectContaining({ drum: 'snare', accent: true }),
    ]);
  });
});

describe('round-trip', () => {
  it('serializes each parsed measure back to its source block', () => {
    const dsl = [
      'res=480 ts=4/4',
      '0 snare',
      '160 snare',
      '320 snare',
      '',
      'res=480 ts=3/4',
      '0 kick',
      '240 snare blue',
    ].join('\n');
    const part = drumPartFromDsl(dsl);
    const emitted = part.measures.map((_, k) => serializeMeasureToDsl(part, k));

    expect(emitted).toEqual([
      'res=480 ts=4/4\n0 snare\n160 snare\n320 snare',
      'res=480 ts=3/4\n0 kick\n240 snare blue',
    ]);
  });

  it('keeps a note charted just before the barline with the measure it is drawn in', () => {
    const dsl = [
      'res=480 ts=4/4',
      '0 snare',
      '',
      'res=480',
      '-10 kick',
      '480 snare',
    ].join('\n');
    const part = drumPartFromDsl(dsl);

    expect(serializeMeasureToDsl(part, 1)).toBe(
      'res=480 ts=4/4\n-10 kick\n480 snare',
    );
  });

  it('keeps the resolution of a compound measure', () => {
    const dsl = 'res=192 ts=6/8\n0 kick\n288 snare';
    const part = drumPartFromDsl(dsl);

    expect(serializeMeasureToDsl(part, 0)).toBe(dsl);
  });

  it('keeps cymbals, toms and accents', () => {
    const dsl = 'res=480 ts=4/4\n0 kick yellow green:accent\n480 blue:tom';
    const part = drumPartFromDsl(dsl);

    expect(serializeMeasureToDsl(part, 0)).toBe(dsl);
  });
});
