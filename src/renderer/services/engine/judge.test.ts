import { describe, expect, it, vi } from 'vitest';
import { Measure, DrawnNote } from '../../../chart-parser/types';
import { Drum } from '../../../chart-parser/kit';
import { makeDrumPart } from '../../../chart-parser/test-support';
import { InputEvent } from '../../input/types';
import { Judge } from './judge';
import { JudgeContext, JudgeHitHandler } from './types';

function note(
  drums: Drum[],
  tick: number,
  marks: { isRest?: boolean; accents?: Drum[]; ghosts?: Drum[] } = {},
): DrawnNote {
  return {
    drums,
    tick,
    isRest: marks.isRest ?? false,
    accentedDrums: marks.accents,
    ghostedDrums: marks.ghosts,
  } as unknown as DrawnNote;
}

function measure(
  notes: DrawnNote[],
  bounds: { startTick: number; endTick: number } = {
    startTick: 0,
    endTick: Number.MAX_SAFE_INTEGER,
  },
): Measure {
  return { notes, ...bounds } as unknown as Measure;
}

function hit(controlId: string, value = 100): InputEvent {
  return { controlId, value };
}

function setup(
  {
    measures = [],
    ...overrides
  }: Partial<JudgeContext> & { measures?: Measure[] } = {},
  options: { tick?: number; enabled?: boolean } = {},
) {
  const onHit = vi.fn<JudgeHitHandler>();
  const engine = new Judge();

  engine.setContext({
    drumPart: makeDrumPart(measures),
    mapping: { snare: ['midi:38'] },
    ...overrides,
  });
  engine.setEnabled(options.enabled ?? true);
  engine.setTick(options.tick ?? 0);
  engine.onHit(onHit);

  return { engine, onHit };
}

describe('Judge', () => {
  it('registers a correct hit and notifies onHit with the matched position', () => {
    const { engine, onHit } = setup(
      { measures: [measure([note(['snare'], 480)])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.isHit(480, 'snare')).toBe(true);
    expect(engine.falseHitCount).toBe(0);
    expect(onHit).toHaveBeenCalledWith({ measureIdx: 0, noteIdx: 0 }, [
      'snare',
    ]);
  });

  it('registers a hit using the remapped control after a remap', () => {
    const drumPart = makeDrumPart([measure([note(['snare'], 480)])]);
    const { engine } = setup(
      { drumPart, mapping: { snare: ['midi:38'] } },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:40'));
    expect(engine.hitCount).toBe(0);

    engine.setContext({
      drumPart,
      mapping: { snare: ['midi:40'] },
    });
    engine.handleInput(hit('midi:40'));
    expect(engine.isHit(480, 'snare')).toBe(true);

    engine.handleInput(hit('midi:38'));
    expect(engine.hitCount).toBe(1);
    expect(engine.falseHitCount).toBe(0);
  });

  it('ignores input with zero value', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480)])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38', 0));

    expect(engine.hitCount).toBe(0);
    expect(engine.falseHitCount).toBe(0);
  });

  it('ignores unmapped controls without counting them as misses', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480)])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:99'));

    expect(engine.falseHitCount).toBe(0);
    expect(engine.hitCount).toBe(0);
  });

  it('counts a miss when no note is near the playhead', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 5000)])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.hitCount).toBe(0);
    expect(engine.falseHitCount).toBe(1);
  });

  it('counts a miss when the nearby note belongs to a different drum', () => {
    const { engine } = setup(
      {
        measures: [measure([note(['kick'], 480)])],
        mapping: { snare: ['midi:38'], kick: ['midi:36'] },
      },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.falseHitCount).toBe(1);
    expect(engine.hitCount).toBe(0);
  });

  it('counts a repeat hit on the same note as a miss', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480)])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));
    engine.handleInput(hit('midi:38'));

    expect(engine.hitCount).toBe(1);
    expect(engine.falseHitCount).toBe(1);
  });

  it('counts every simultaneous wrong hit at the same tick', () => {
    const { engine } = setup(
      {
        measures: [
          measure([note(['snare'], 5000)], { startTick: 0, endTick: 10000 }),
        ],
        mapping: {
          crash: ['midi:49'],
          ride: ['midi:51'],
          tom1: ['midi:50'],
        },
      },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:49'));
    engine.handleInput(hit('midi:51'));
    engine.handleInput(hit('midi:50'));

    expect(engine.falseHitCount).toBe(3);
  });

  it('never wipes false hits on backward setTick, regardless of magnitude', () => {
    const { engine } = setup(
      {
        measures: [
          measure([note(['snare'], 5000)], { startTick: 0, endTick: 10000 }),
        ],
        mapping: { crash: ['midi:49'] },
      },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:49'));
    expect(engine.falseHitCount).toBe(1);

    engine.setTick(1);
    engine.setTick(490);
    engine.handleInput(hit('midi:49'));

    expect(engine.falseHitCount).toBe(2);
  });

  it('drops only false hits ahead of a genuine rewind, keeping earlier ones', () => {
    const { engine } = setup(
      {
        measures: [
          measure([note(['snare'], 5000)], { startTick: 0, endTick: 10000 }),
        ],
        mapping: { crash: ['midi:49'] },
      },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:49'));
    engine.setTick(2000);
    engine.handleInput(hit('midi:49'));
    expect(engine.falseHitCount).toBe(2);

    engine.rewindTo(1000);

    expect(engine.falseHitCount).toBe(1);
  });

  it('keeps a recorded hit through backward setTick, regardless of magnitude', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480)])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));
    expect(engine.isHit(480, 'snare')).toBe(true);

    engine.setTick(1);

    expect(engine.isHit(480, 'snare')).toBe(true);
    expect(engine.hitCount).toBe(1);
  });

  it('does nothing while the current tick is undefined', () => {
    const { engine } = setup({ measures: [measure([note(['snare'], 480)])] });

    engine.setTick(undefined);
    engine.handleInput(hit('midi:38'));

    expect(engine.hitCount).toBe(0);
    expect(engine.falseHitCount).toBe(0);
  });

  it('clears hits ahead of the playhead when rewinding', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480)])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));
    expect(engine.isHit(480, 'snare')).toBe(true);

    engine.rewindTo(100);

    expect(engine.isHit(480, 'snare')).toBe(false);
    expect(engine.falseHitCount).toBe(0);
  });

  it('preserves hit state when the same Drum part is given again', () => {
    const drumPart = makeDrumPart([measure([note(['snare'], 480)])]);
    const { engine } = setup({ drumPart }, { tick: 480 });

    engine.handleInput(hit('midi:38'));
    expect(engine.hitCount).toBe(1);

    engine.setContext({
      drumPart,
      mapping: { snare: ['midi:38'] },
    });

    expect(engine.hitCount).toBe(1);
    expect(engine.isHit(480, 'snare')).toBe(true);
  });

  it('clears all hit state when the Drum part changes', () => {
    const measures = [measure([note(['snare'], 480)])];
    const { engine } = setup({ measures }, { tick: 480 });

    engine.handleInput(hit('midi:38'));
    expect(engine.hitCount).toBe(1);

    engine.setContext({
      drumPart: makeDrumPart(measures),
      mapping: { snare: ['midi:38'] },
    });

    expect(engine.hitCount).toBe(0);
  });

  it('picks the closest matching note among several', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 530), note(['snare'], 490)])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.isHit(490, 'snare')).toBe(true);
    expect(engine.isHit(530, 'snare')).toBe(false);
  });

  it('skips rest notes when matching', () => {
    const { engine } = setup(
      {
        measures: [
          measure(
            [note(['snare'], 480, { isRest: true }), note(['kick'], 9000)],
            {
              startTick: 0,
              endTick: 10000,
            },
          ),
        ],
      },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.hitCount).toBe(0);
    expect(engine.falseHitCount).toBe(1);
  });

  it('ignores hits when not enabled', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480)])] },
      { tick: 480, enabled: false },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.hitCount).toBe(0);
    expect(engine.falseHitCount).toBe(0);
  });

  it('resumes registering hits after enabled transitions to true', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480)])] },
      { tick: 480, enabled: false },
    );

    engine.handleInput(hit('midi:38'));
    expect(engine.hitCount).toBe(0);

    engine.setEnabled(true);
    engine.handleInput(hit('midi:38'));

    expect(engine.isHit(480, 'snare')).toBe(true);
    expect(engine.falseHitCount).toBe(0);
  });

  it('rejects a soft hit on an accented note as a miss', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480, { accents: ['snare'] })])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38', 80));

    expect(engine.hitCount).toBe(0);
    expect(engine.falseHitCount).toBe(1);
  });

  it('accepts a hard hit on an accented note', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480, { accents: ['snare'] })])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38', 110));

    expect(engine.isHit(480, 'snare')).toBe(true);
    expect(engine.falseHitCount).toBe(0);
  });

  it('rejects a loud hit on a ghost note as a miss', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480, { ghosts: ['snare'] })])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38', 80));

    expect(engine.hitCount).toBe(0);
    expect(engine.falseHitCount).toBe(1);
  });

  it('accepts a soft hit on a ghost note', () => {
    const { engine } = setup(
      { measures: [measure([note(['snare'], 480, { ghosts: ['snare'] })])] },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38', 30));

    expect(engine.isHit(480, 'snare')).toBe(true);
    expect(engine.falseHitCount).toBe(0);
  });

  it('does not count a false hit inside a fully silent measure', () => {
    const { engine } = setup(
      {
        measures: [
          measure([note(['snare'], 480, { isRest: true })], {
            startTick: 0,
            endTick: 1920,
          }),
        ],
      },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.hitCount).toBe(0);
    expect(engine.falseHitCount).toBe(0);
  });

  it('still counts a false hit in a measure that contains notes', () => {
    const { engine } = setup(
      {
        measures: [
          measure([note(['snare'], 5000)], { startTick: 0, endTick: 10000 }),
        ],
      },
      { tick: 480 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.falseHitCount).toBe(1);
  });

  it('does not count a false hit past the last measure', () => {
    const { engine } = setup(
      {
        measures: [
          measure([note(['snare'], 480)], { startTick: 0, endTick: 1920 }),
        ],
      },
      { tick: 5000 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.hitCount).toBe(0);
    expect(engine.falseHitCount).toBe(0);
  });

  it('still registers a late hit on the final note past the last measure', () => {
    const { engine } = setup(
      {
        measures: [
          measure([note(['snare'], 1900)], { startTick: 0, endTick: 1920 }),
        ],
      },
      { tick: 1950 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.isHit(1900, 'snare')).toBe(true);
    expect(engine.falseHitCount).toBe(0);
  });

  it('counts a false hit played alongside a correct early hit into a silent measure', () => {
    const { engine } = setup(
      {
        measures: [
          measure([note(['snare'], 1000, { isRest: true })], {
            startTick: 0,
            endTick: 1920,
          }),
          measure([note(['snare'], 1950)], { startTick: 1920, endTick: 3840 }),
        ],
        mapping: { snare: ['midi:38'], tom1: ['midi:48'] },
      },
      { tick: 1900 },
    );

    engine.handleInput(hit('midi:38'));
    engine.handleInput(hit('midi:48'));

    expect(engine.isHit(1950, 'snare')).toBe(true);
    expect(engine.falseHitCount).toBe(1);
  });

  it('registers an early hit on a note in the next measure from a silent measure', () => {
    const { engine } = setup(
      {
        measures: [
          measure([note(['snare'], 1000, { isRest: true })], {
            startTick: 0,
            endTick: 1920,
          }),
          measure([note(['snare'], 1950)], { startTick: 1920, endTick: 3840 }),
        ],
      },
      { tick: 1900 },
    );

    engine.handleInput(hit('midi:38'));

    expect(engine.isHit(1950, 'snare')).toBe(true);
    expect(engine.falseHitCount).toBe(0);
  });

  it('stops notifying a removed hit listener', () => {
    const onHit = vi.fn<JudgeHitHandler>();
    const engine = new Judge();

    engine.setContext({
      drumPart: makeDrumPart([measure([note(['snare'], 480)])]),
      mapping: { snare: ['midi:38'] },
    });
    engine.setEnabled(true);
    engine.setTick(480);

    const unsubscribe = engine.onHit(onHit);

    unsubscribe();
    engine.handleInput(hit('midi:38'));

    expect(onHit).not.toHaveBeenCalled();
    expect(engine.isHit(480, 'snare')).toBe(true);
  });

  it('matches Hits by Drum on a notated Drum part, double kicks included', () => {
    const drumPart = makeDrumPart({
      timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
      notes: [
        {
          tick: 0,
          drum: 'kick',
          accent: false,
          ghost: false,
          doubleKick: true,
          flam: false,
        },
        {
          tick: 480,
          drum: 'snare',
          accent: true,
          ghost: false,
          doubleKick: false,
          flam: false,
        },
      ],
    });
    const { engine, onHit } = setup(
      { drumPart, mapping: { kick: ['midi:36'], snare: ['midi:38'] } },
      { tick: 0 },
    );

    engine.handleInput(hit('midi:36'));
    engine.setTick(480);
    engine.handleInput(hit('midi:38', 80));
    engine.handleInput(hit('midi:38', 100));

    expect(engine.isHit(0, 'kick')).toBe(true);
    expect(engine.isHit(480, 'snare')).toBe(true);
    expect(onHit).toHaveBeenCalledTimes(2);
    expect(onHit).toHaveBeenLastCalledWith({ measureIdx: 0, noteIdx: 1 }, [
      'snare',
    ]);
  });

  describe('loop region', () => {
    it('ignores notes outside the active loop region and scores early seam hits against the loop start across wrap', () => {
      const onHit = vi.fn<JudgeHitHandler>();
      const { engine } = setup(
        {
          measures: [
            measure([note(['snare'], 0)], { startTick: 0, endTick: 1920 }),
            measure([note(['snare'], 1920), note(['kick'], 3360)], {
              startTick: 1920,
              endTick: 3840,
            }),
            measure([note(['snare'], 3840)], {
              startTick: 3840,
              endTick: 5760,
            }),
          ],
        },
        { tick: 1920 },
      );

      engine.onHit(onHit);
      engine.setLoopRegion({ startTick: 1920, endTick: 3840 });

      engine.handleInput(hit('midi:38'));
      expect(engine.isHit(1920, 'snare')).toBe(true);
      expect(onHit).toHaveBeenLastCalledWith({ measureIdx: 1, noteIdx: 0 }, [
        'snare',
      ]);

      engine.setTick(3800);
      expect(engine.isHit(1920, 'snare')).toBe(false);

      engine.handleInput(hit('midi:38'));
      expect(engine.isHit(3840, 'snare')).toBe(false);
      expect(engine.isHit(0, 'snare')).toBe(false);
      expect(engine.isHit(1920, 'snare')).toBe(true);

      engine.setTick(1920);
      expect(engine.isHit(1920, 'snare')).toBe(true);
    });
  });
});
