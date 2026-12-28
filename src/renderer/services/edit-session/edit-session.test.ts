import { describe, expect, it } from 'vitest';
import { Kit, kitFor } from '../../../chart-parser/kit';
import { makeDrumPart } from '../../../chart-parser/test-support';
import { Note } from '../../../chart-parser/types';
import { EditSession } from './edit-session';

const note = (
  tick: number,
  drum: Note['drum'],
  marks: Partial<Note> = {},
): Note => ({
  tick,
  drum,
  accent: false,
  ghost: false,
  doubleKick: false,
  flam: false,
  ...marks,
});
/** Two Measures of 4/4 at 480 ticks per Beat: Measure 1 starts at tick 1920. */
const twoMeasures = (notes: Note[], kit?: Kit) =>
  makeDrumPart({
    timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
    notes: [...notes, note(1920, 'kick')],
    kit,
  });
const drumsAt = (notes: readonly Note[]) =>
  notes.map(({ tick, drum }) => `${tick} ${drum}`);

describe('EditSession', () => {
  it('starts out playing the Original Drum part', () => {
    const original = twoMeasures([note(0, 'kick')]);

    expect(EditSession.start(original).drumPart).toBe(original);
  });

  it('adds a plain Note on an empty Step', () => {
    const session = EditSession.start(twoMeasures([note(0, 'kick')]));
    const { session: edited } = session.addNote(0, 240, 'snare');

    expect(edited.drumPart.notesIn(0)).toEqual([
      note(0, 'kick'),
      note(240, 'snare'),
    ]);
  });

  it('replaces the Note on another Drum of the same Lane at that tick', () => {
    const tom3 = note(480, 'tom3', { accent: true });
    const session = EditSession.start(twoMeasures([note(480, 'snare'), tom3]));
    const { session: edited, replaced } = session.addNote(0, 480, 'crash');

    expect(replaced).toEqual([tom3]);
    expect(drumsAt(edited.drumPart.notesIn(0))).toEqual([
      '480 snare',
      '480 crash',
    ]);
  });

  it('leaves Off-grid Notes of the same Lane nearby alone', () => {
    const session = EditSession.start(twoMeasures([note(481, 'tom3')]));
    const { session: edited, replaced } = session.addNote(0, 480, 'crash');

    expect(replaced).toEqual([]);
    expect(drumsAt(edited.drumPart.notesIn(0))).toEqual([
      '480 crash',
      '481 tom3',
    ]);
  });

  it('removes a Note, Off-grid Notes included', () => {
    const offGrid = note(481, 'snare', { ghost: true });
    const session = EditSession.start(twoMeasures([note(0, 'kick'), offGrid]));
    const edited = session.removeNote(0, offGrid);

    expect(edited.drumPart.notesIn(0)).toEqual([note(0, 'kick')]);
  });

  it('tells a double kick apart from a kick at the same tick', () => {
    const doubleKick = note(0, 'kick', { doubleKick: true });
    const session = EditSession.start(
      twoMeasures([note(0, 'kick'), doubleKick]),
    );
    const edited = session.removeNote(0, doubleKick);

    expect(edited.drumPart.notesIn(0)).toEqual([note(0, 'kick')]);
  });

  it('keeps the last Measure when every Note in it is removed', () => {
    const session = EditSession.start(twoMeasures([note(0, 'kick')]));
    const edited = session.removeNote(1, note(1920, 'kick'));

    expect(edited.drumPart.measures).toHaveLength(2);
    expect(edited.drumPart.notesIn(1)).toEqual([]);
  });

  it('keeps the Notes of every edited Measure, by Measure index', () => {
    const session = EditSession.start(twoMeasures([note(0, 'kick')]));
    const edited = session
      .addNote(0, 480, 'snare')
      .session.removeNote(1, note(1920, 'kick'));

    expect(edited.editedMeasures).toEqual(
      new Map([
        [0, [note(0, 'kick'), note(480, 'snare')]],
        [1, []],
      ]),
    );
    expect(edited.original.notesIn(1)).toEqual([note(1920, 'kick')]);
  });

  describe('writing Articulations', () => {
    it('writes the picked Articulation on a Note', () => {
      const session = EditSession.start(twoMeasures([note(480, 'snare')]));
      const { session: edited } = session.writeArticulation(
        0,
        480,
        'snare',
        'ghost',
      );

      expect(edited.drumPart.notesIn(0)).toEqual([
        note(480, 'snare', { ghost: true }),
      ]);
    });
    it('writes a Note with the picked Articulation on an empty Cell, replacing the Note of the same Lane', () => {
      const tom3 = note(480, 'tom3');
      const session = EditSession.start(twoMeasures([tom3]));
      const { session: edited, replaced } = session.writeArticulation(
        0,
        480,
        'crash',
        'ghost',
      );

      expect(replaced).toEqual([tom3]);
      expect(edited.drumPart.notesIn(0)).toEqual([
        note(480, 'crash', { ghost: true }),
      ]);
    });

    it.each([
      ['an accented Flam', { flam: true, accent: true }],
      ['a ghosted Flam', { flam: true, ghost: true }],
    ])(
      'writes only Flam when Flam is picked on %s from the Chart',
      (_, marks) => {
        const session = EditSession.start(
          twoMeasures([note(480, 'snare', marks)]),
        );
        const { session: edited } = session.writeArticulation(
          0,
          480,
          'snare',
          'flam',
        );

        expect(edited.drumPart.notesIn(0)).toEqual([
          note(480, 'snare', { flam: true }),
        ]);
      },
    );

    it('leaves the session as it is when the Note already has the picked Articulation', () => {
      const session = EditSession.start(
        twoMeasures([note(480, 'snare', { accent: true })]),
      );
      const { session: edited } = session.writeArticulation(
        0,
        480,
        'snare',
        'accent',
      );

      expect(edited).toBe(session);
      expect(edited.canUndo).toBe(false);
    });
  });

  describe('switching a kick to a double kick', () => {
    it('switches a kick Note to a double kick and back', () => {
      const session = EditSession.start(twoMeasures([note(480, 'kick')]));
      const doubled = session.toggleDoubleKick(0, note(480, 'kick'));
      const back = doubled.toggleDoubleKick(
        0,
        note(480, 'kick', { doubleKick: true }),
      );

      expect(doubled.drumPart.notesIn(0)).toEqual([
        note(480, 'kick', { doubleKick: true }),
      ]);
      expect(back.drumPart.notesIn(0)).toEqual([note(480, 'kick')]);
    });

    it('keeps the accent of a kick from the Chart', () => {
      const session = EditSession.start(
        twoMeasures([note(480, 'kick', { accent: true })]),
      );

      expect(
        session.toggleDoubleKick(0, note(480, 'kick')).drumPart.notesIn(0),
      ).toEqual([note(480, 'kick', { accent: true, doubleKick: true })]);
    });

    it('leaves a kick as it is when a double kick is already at its tick', () => {
      const doubleKick = note(480, 'kick', { doubleKick: true });
      const session = EditSession.start(
        twoMeasures([note(480, 'kick'), doubleKick]),
      );

      expect(session.toggleDoubleKick(0, note(480, 'kick'))).toBe(session);
    });

    it('leaves out of undo a toggle that finds no kick', () => {
      const started = EditSession.start(twoMeasures([note(0, 'kick')]));

      expect(started.toggleDoubleKick(0, note(480, 'kick')).canUndo).toBe(
        false,
      );
    });
  });

  describe('undoing and redoing', () => {
    it('undoes the last change, leaving no Measure edited that was not before', () => {
      const started = EditSession.start(twoMeasures([note(0, 'kick')]));
      const undone = started.addNote(0, 480, 'snare').session.undo();

      expect(drumsAt(undone.drumPart.notesIn(0))).toEqual(['0 kick']);
      expect(undone.editedMeasures).toEqual(new Map());
    });

    it('redoes an undone change', () => {
      const started = EditSession.start(twoMeasures([note(0, 'kick')]));
      const redone = started.addNote(0, 480, 'snare').session.undo().redo();

      expect(drumsAt(redone.drumPart.notesIn(0))).toEqual([
        '0 kick',
        '480 snare',
      ]);
      expect(redone.editedMeasures).toEqual(
        new Map([[0, [note(0, 'kick'), note(480, 'snare')]]]),
      );
    });

    it('undoes one change at a time, latest first, across Measures', () => {
      const started = EditSession.start(twoMeasures([note(0, 'kick')]));
      const edited = started
        .addNote(0, 480, 'snare')
        .session.writeArticulation(0, 480, 'snare', 'accent')
        .session.removeNote(1, note(1920, 'kick'));
      const once = edited.undo();

      expect(drumsAt(once.drumPart.notesIn(1))).toEqual(['1920 kick']);
      expect(once.drumPart.notesIn(0)).toEqual([
        note(0, 'kick'),
        note(480, 'snare', { accent: true }),
      ]);

      const twice = once.undo();

      expect(twice.drumPart.notesIn(0)).toEqual([
        note(0, 'kick'),
        note(480, 'snare'),
      ]);

      const thrice = twice.undo();

      expect(drumsAt(thrice.drumPart.notesIn(0))).toEqual(['0 kick']);
      expect(thrice.canUndo).toBe(false);
      expect(thrice.undo()).toBe(thrice);
    });

    it('drops the undone changes once a new change is made', () => {
      const started = EditSession.start(twoMeasures([note(0, 'kick')]));
      const changed = started
        .addNote(0, 480, 'snare')
        .session.undo()
        .addNote(0, 960, 'hihat').session;

      expect(changed.canRedo).toBe(false);
      expect(changed.redo()).toBe(changed);
      expect(drumsAt(changed.drumPart.notesIn(0))).toEqual([
        '0 kick',
        '960 hihat',
      ]);
    });
  });

  describe('resuming stored edits', () => {
    it('plays the Original Drum part with each stored Measure in place', () => {
      const original = twoMeasures([note(0, 'kick')]);
      // Stored edits come back from JSON with string keys.
      const stored = JSON.parse(
        JSON.stringify({ 1: [note(1920, 'snare')] }),
      ) as Record<number, Note[]>;
      const session = EditSession.resume(original, stored);

      expect(session.original).toBe(original);
      expect(drumsAt(session.drumPart.notesIn(0))).toEqual(['0 kick']);
      expect(drumsAt(session.drumPart.notesIn(1))).toEqual(['1920 snare']);
      expect(session.editedMeasures).toEqual(
        new Map([[1, [note(1920, 'snare')]]]),
      );
    });

    it('keeps editing on top of the stored edits', () => {
      const session = EditSession.resume(twoMeasures([note(0, 'kick')]), {
        1: [],
      }).addNote(0, 480, 'snare').session;

      expect(session.editedMeasures).toEqual(
        new Map([
          [1, []],
          [0, [note(0, 'kick'), note(480, 'snare')]],
        ]),
      );
    });

    it('has nothing to undo, as the stored edits come from an earlier visit', () => {
      const session = EditSession.resume(twoMeasures([note(0, 'kick')]), {
        1: [],
      });

      expect(session.canUndo).toBe(false);
      expect(session.undo()).toBe(session);
    });

    it("refuses stored Notes that don't fit the Drum part", () => {
      const original = twoMeasures([]);

      expect(() =>
        EditSession.resume(original, { 0: [note(1920, 'kick')] }),
      ).toThrow("A Note at tick 1920 isn't in Measure 0");
    });
  });

  describe('copying and pasting a Measure', () => {
    it("replaces every Note in the target, Off-grid ones included, shifted to the target's start", () => {
      const session = EditSession.start(
        twoMeasures([note(0, 'kick'), note(480, 'snare', { accent: true })]),
      ).addNote(1, 1920 + 101, 'hihat').session;
      const copied = session.copyMeasure(0);
      const pasted = session.pasteMeasure(1, copied);

      expect(pasted.drumPart.notesIn(1)).toEqual([
        note(1920, 'kick'),
        note(2400, 'snare', { accent: true }),
      ]);
    });

    it('copies the Notes as currently edited', () => {
      const session = EditSession.start(twoMeasures([note(0, 'kick')])).addNote(
        0,
        480,
        'snare',
      ).session;
      const pasted = session.pasteMeasure(1, session.copyMeasure(0));

      expect(drumsAt(pasted.drumPart.notesIn(1))).toEqual([
        '1920 kick',
        '2400 snare',
      ]);
    });

    it('blocks pasting between Measures with different time signatures', () => {
      const session = EditSession.start(
        makeDrumPart({
          timeSignatures: [
            { tick: 0, numerator: 4, denominator: 4 },
            { tick: 1920, numerator: 3, denominator: 4 },
          ],
          notes: [note(0, 'snare'), note(1920, 'kick')],
        }),
      );
      const copied = session.copyMeasure(0);

      expect(session.pasteBlockerFor(1, copied)).toBe('time-signature');
      expect(session.pasteMeasure(1, copied)).toBe(session);
    });

    describe('blocks a paste that would move a copied Note out of the Measure', () => {
      it('when a Note charted just before its barline would land before the first one', () => {
        const session = EditSession.start(twoMeasures([note(1915, 'snare')]));
        const copied = session.copyMeasure(1);

        expect(drumsAt(copied.notes)).toEqual(['1915 snare', '1920 kick']);
        expect(session.pasteBlockerFor(0, copied)).toBe('outside-measure');
        expect(session.pasteMeasure(0, copied)).toBe(session);
      });

      it("when a Note at the end of the last Measure would land on the next Measure's barline", () => {
        const session = EditSession.start(twoMeasures([note(3835, 'snare')]));
        const copied = session.copyMeasure(1);

        expect(drumsAt(copied.notes)).toEqual(['1920 kick', '3835 snare']);
        expect(session.pasteBlockerFor(0, copied)).toBe('outside-measure');
        expect(session.pasteMeasure(0, copied)).toBe(session);
      });

      it('when a time signature change cuts the target Measure short', () => {
        // Measure 1 runs from 1920 until the 3/4 at 3000 starts Measure 2.
        const session = EditSession.start(
          makeDrumPart({
            timeSignatures: [
              { tick: 0, numerator: 4, denominator: 4 },
              { tick: 3000, numerator: 3, denominator: 4 },
            ],
            notes: [
              note(1440, 'snare'),
              note(1920, 'kick'),
              note(3000, 'kick'),
            ],
          }),
        );
        const copied = session.copyMeasure(0);

        expect(session.pasteBlockerFor(1, copied)).toBe('outside-measure');
        expect(session.pasteMeasure(1, copied)).toBe(session);
      });
    });

    it('undoes a paste, bringing back the Notes it replaced', () => {
      const session = EditSession.start(twoMeasures([note(0, 'snare')]));
      const undone = session.pasteMeasure(1, session.copyMeasure(0)).undo();

      expect(drumsAt(undone.drumPart.notesIn(1))).toEqual(['1920 kick']);
      expect(undone.canRedo).toBe(true);
    });

    describe('onto another difficulty of the Song', () => {
      const expert = EditSession.start(
        twoMeasures([note(0, 'kick'), note(480, 'ride'), note(960, 'snare')]),
      );
      const hard = (kit: Kit) =>
        EditSession.start(twoMeasures([note(0, 'snare')], kit));

      it('pastes when the target Kit has every copied Drum', () => {
        const copied = expert.copyMeasure(0);
        const pasted = hard(
          kitFor({ proDrums: true, fiveLaneDrums: false }),
        ).pasteMeasure(1, copied);

        expect(drumsAt(pasted.drumPart.notesIn(1))).toEqual([
          '1920 kick',
          '2400 ride',
          '2880 snare',
        ]);
      });

      it('blocks pasting a Drum the target Kit lacks', () => {
        const target = hard(kitFor({ proDrums: true, fiveLaneDrums: true }));
        const copied = expert.copyMeasure(0);

        expect(target.pasteBlockerFor(1, copied)).toBe('missing-drum');
        expect(target.pasteMeasure(1, copied)).toBe(target);
      });
    });
  });

  describe('reverting', () => {
    it('restores a Measure to the Original Drum part', () => {
      const original = twoMeasures([note(0, 'kick')]);
      const reverted = EditSession.start(original)
        .addNote(0, 480, 'snare')
        .session.removeNote(1, note(1920, 'kick'))
        .revertMeasure(0);

      expect(reverted.drumPart.notesIn(0)).toEqual([note(0, 'kick')]);
      expect(reverted.drumPart.notesIn(1)).toEqual([]);
      expect(reverted.editedMeasures).toEqual(new Map([[1, []]]));
    });

    it('stops counting a Measure as edited once its Notes match the Original Drum part again', () => {
      const original = twoMeasures([note(0, 'kick'), note(0, 'snare')]);
      const restored = EditSession.start(original)
        .removeNote(0, note(0, 'kick'))
        .addNote(0, 0, 'kick').session;

      expect(drumsAt(restored.drumPart.notesIn(0))).toEqual([
        '0 snare',
        '0 kick',
      ]);
      expect(restored.editedMeasures).toEqual(new Map());
    });

    it('still counts a Measure as edited when only an Articulation differs', () => {
      const original = twoMeasures([note(0, 'snare')]);
      const { session: accented } = EditSession.start(
        original,
      ).writeArticulation(0, 0, 'snare', 'accent');

      expect(accented.editedMeasures).toEqual(
        new Map([[0, [note(0, 'snare', { accent: true })]]]),
      );
    });

    it('restores the whole Drum part to the Original Drum part', () => {
      const original = twoMeasures([note(0, 'kick')]);
      const reverted = EditSession.start(original)
        .addNote(0, 480, 'snare')
        .session.removeNote(1, note(1920, 'kick'))
        .revertDrumPart();

      expect(reverted.drumPart).toBe(original);
      expect(reverted.editedMeasures).toEqual(new Map());
    });

    it('undoes reverting a Measure', () => {
      const edited = EditSession.start(twoMeasures([note(0, 'kick')])).addNote(
        0,
        480,
        'snare',
      ).session;
      const undone = edited.revertMeasure(0).undo();

      expect(undone.drumPart.notesIn(0)).toEqual(edited.drumPart.notesIn(0));
      expect(undone.editedMeasures).toEqual(edited.editedMeasures);
    });

    it('undoes reverting the whole Drum part', () => {
      const edited = EditSession.start(twoMeasures([note(0, 'kick')]))
        .addNote(0, 480, 'snare')
        .session.removeNote(1, note(1920, 'kick'));
      const undone = edited.revertDrumPart().undo();

      expect(undone.drumPart).toBe(edited.drumPart);
      expect(undone.editedMeasures).toEqual(
        new Map([
          [0, [note(0, 'kick'), note(480, 'snare')]],
          [1, []],
        ]),
      );
    });

    it('leaves out reverting when nothing is edited', () => {
      const started = EditSession.start(twoMeasures([note(0, 'kick')]));

      expect(started.revertMeasure(0)).toBe(started);
      expect(started.revertDrumPart()).toBe(started);
    });
  });

  describe('converting tom 1 + snare to Flams', () => {
    it('converts every pair of the Drum part, edited Measures included, as a single change to undo', () => {
      const edited = EditSession.start(
        twoMeasures([
          note(0, 'snare'),
          note(0, 'tom1'),
          note(2400, 'tom1'),
          note(2400, 'snare'),
        ]),
      )
        .addNote(0, 480, 'snare')
        .session.addNote(0, 480, 'tom1').session;
      const converted = edited.convertTomSnarePairsToFlams();

      expect(converted.drumPart.notesIn(0)).toEqual([
        note(0, 'snare', { flam: true }),
        note(480, 'snare', { flam: true }),
      ]);
      expect(converted.drumPart.notesIn(1)).toEqual([
        note(1920, 'kick'),
        note(2400, 'snare', { flam: true }),
      ]);
      expect([...converted.editedMeasures.keys()].sort()).toEqual([0, 1]);

      const undone = converted.undo();

      expect(undone.drumPart).toBe(edited.drumPart);
      expect(undone.editedMeasures).toBe(edited.editedMeasures);
    });

    it('leaves the other Notes at the tick, and Notes only close to each other, as they are', () => {
      const converted = EditSession.start(
        twoMeasures([
          note(0, 'kick'),
          note(0, 'crash', { accent: true }),
          note(0, 'tom1'),
          note(0, 'snare'),
          note(950, 'tom1'),
          note(960, 'snare'),
        ]),
      ).convertTomSnarePairsToFlams();

      expect(drumsAt(converted.drumPart.notesIn(0)).sort()).toEqual([
        '0 crash',
        '0 kick',
        '0 snare',
        '950 tom1',
        '960 snare',
      ]);
      expect(converted.drumPart.notesIn(0)).toContainEqual(
        note(0, 'crash', { accent: true }),
      );
      expect(converted.drumPart.notesIn(0)).toContainEqual(note(960, 'snare'));
    });

    it('writes a plain Flam, whatever marks the pair carries', () => {
      const converted = EditSession.start(
        twoMeasures([
          note(0, 'tom1', { accent: true }),
          note(0, 'snare', { ghost: true }),
          note(480, 'tom1', { flam: true }),
          note(480, 'snare', { flam: true, accent: true }),
        ]),
      ).convertTomSnarePairsToFlams();

      expect(converted.drumPart.notesIn(0)).toEqual([
        note(0, 'snare', { flam: true }),
        note(480, 'snare', { flam: true }),
      ]);
    });

    it('counts the pairs and the Measures they are in', () => {
      const session = EditSession.start(
        twoMeasures([
          note(0, 'tom1'),
          note(0, 'snare'),
          note(480, 'tom1'),
          note(480, 'snare'),
          note(960, 'snare'),
          note(2400, 'tom1'),
          note(2400, 'snare'),
        ]),
      );

      expect(session.countTomSnarePairs()).toEqual({ pairs: 3, measures: 2 });
      expect(session.flamConversionBlocker).toBeUndefined();
    });

    it.each([
      {
        why: 'there is no pair',
        kit: kitFor({ proDrums: true, fiveLaneDrums: false }),
        notes: [note(0, 'tom1'), note(480, 'snare')],
        blocker: 'no-pairs',
      },
      {
        why: 'the Kit has no hihat to tell tom 1 from',
        kit: kitFor({ proDrums: false, fiveLaneDrums: false }),
        notes: [note(0, 'tom1'), note(0, 'snare')],
        blocker: 'ambiguous-tom1',
      },
      {
        why: 'the Kit has no tom 1',
        kit: kitFor({ proDrums: false, fiveLaneDrums: true }),
        notes: [note(0, 'hihat'), note(0, 'snare')],
        blocker: 'no-tom1',
      },
    ])('is blocked when $why', ({ kit, notes, blocker }) => {
      const session = EditSession.start(twoMeasures(notes, kit));

      expect(session.flamConversionBlocker).toBe(blocker);
      expect(session.convertTomSnarePairsToFlams()).toBe(session);
    });
  });

  describe('converting tom 2 to tom 3', () => {
    it('moves every tom 2 of the Drum part, edited Measures included, as a single change to undo', () => {
      const edited = EditSession.start(
        twoMeasures([note(0, 'tom2'), note(480, 'tom1'), note(2400, 'tom2')]),
      ).addNote(0, 960, 'tom2').session;
      const converted = edited.convertTom2ToTom3();

      expect(drumsAt(converted.drumPart.notesIn(0))).toEqual([
        '0 tom3',
        '480 tom1',
        '960 tom3',
      ]);
      expect(drumsAt(converted.drumPart.notesIn(1))).toEqual([
        '1920 kick',
        '2400 tom3',
      ]);
      expect([...converted.editedMeasures.keys()].sort()).toEqual([0, 1]);

      const undone = converted.undo();

      expect(undone.drumPart).toBe(edited.drumPart);
      expect(undone.editedMeasures).toBe(edited.editedMeasures);
    });

    it('leaves a tom 2 at the same tick as a crash or tom 3, and that Note, as they are', () => {
      const converted = EditSession.start(
        twoMeasures([
          note(0, 'tom2'),
          note(0, 'crash', { accent: true }),
          note(480, 'tom2', { ghost: true }),
          note(480, 'tom3'),
          note(950, 'tom2'),
          note(960, 'crash'),
          note(1440, 'kick'),
          note(1440, 'tom2'),
        ]),
      ).convertTom2ToTom3();
      const notes = converted.drumPart.notesIn(0);

      expect(drumsAt(notes).sort()).toEqual([
        '0 crash',
        '0 tom2',
        '1440 kick',
        '1440 tom3',
        '480 tom2',
        '480 tom3',
        '950 tom3',
        '960 crash',
      ]);
      expect(notes).toContainEqual(note(0, 'crash', { accent: true }));
      expect(notes).toContainEqual(note(480, 'tom2', { ghost: true }));
    });

    it('keeps the marks of a Note it moves', () => {
      const converted = EditSession.start(
        twoMeasures([
          note(0, 'tom2', { accent: true }),
          note(480, 'tom2', { ghost: true }),
          note(960, 'tom2', { flam: true, accent: true }),
        ]),
      ).convertTom2ToTom3();

      expect(converted.drumPart.notesIn(0)).toEqual([
        note(0, 'tom3', { accent: true }),
        note(480, 'tom3', { ghost: true }),
        note(960, 'tom3', { flam: true, accent: true }),
      ]);
    });

    it('counts the Notes that move, their Measures, those that stay, and the tom 3 Notes already there', () => {
      const session = EditSession.start(
        twoMeasures([
          note(0, 'tom2'),
          note(480, 'tom2'),
          note(960, 'tom2'),
          note(960, 'crash'),
          note(1440, 'tom3'),
          note(2400, 'tom2'),
          note(2400, 'tom3'),
        ]),
      );

      expect(session.countTom2Notes()).toEqual({
        moving: 2,
        measures: 1,
        staying: 2,
        existingTom3: 2,
      });
      expect(session.tom2ConversionBlocker).toBeUndefined();
    });

    it.each([
      {
        why: 'there is no tom 2',
        kit: kitFor({ proDrums: true, fiveLaneDrums: false }),
        notes: [note(0, 'tom1'), note(480, 'ride')],
        blocker: 'no-tom2',
      },
      {
        why: 'no tom 2 can move',
        kit: kitFor({ proDrums: true, fiveLaneDrums: false }),
        notes: [note(0, 'tom2'), note(0, 'crash')],
        blocker: 'lane-taken',
      },
      {
        why: 'the Kit has no ride to tell tom 2 from',
        kit: kitFor({ proDrums: false, fiveLaneDrums: false }),
        notes: [note(0, 'tom2')],
        blocker: 'ambiguous-tom2',
      },
      {
        why: 'the Kit has no tom 1',
        kit: kitFor({ proDrums: false, fiveLaneDrums: true }),
        notes: [note(0, 'tom2')],
        blocker: 'no-tom1',
      },
    ])('is blocked when $why', ({ kit, notes, blocker }) => {
      const session = EditSession.start(twoMeasures(notes, kit));

      expect(session.tom2ConversionBlocker).toBe(blocker);
      expect(session.convertTom2ToTom3()).toBe(session);
    });
  });
});
