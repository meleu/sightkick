import { describe, it, expect } from 'vitest';
import { drumTypes, noteFlags, noteTypes } from 'scan-chart';
import {
  DRUMS,
  drumForKey,
  kitFor,
  kitForChart,
  notationKey,
  PRO_KIT,
  type Kit,
} from './kit';

const { cymbal, tom } = noteFlags;

function drumsIn(kit: Kit) {
  return DRUMS.filter((drum) => kit.codeFor(drum) !== null);
}

describe('Kit', () => {
  describe('4-lane pro', () => {
    const kit = kitFor({ proDrums: true, fiveLaneDrums: false });

    it('is the pro Kit', () => {
      expect(kit).toBe(PRO_KIT);
    });

    it('round-trips every Drum through type + flags', () => {
      expect(drumsIn(kit)).toEqual(DRUMS);

      for (const drum of DRUMS) {
        const code = kit.codeFor(drum);

        expect(code).not.toBeNull();
        expect(kit.drumOf(code!)).toBe(drum);
      }
    });

    it('reads the cymbal flag on each note type', () => {
      expect(kit.drumOf({ type: noteTypes.kick, flags: 0 })).toBe('kick');
      expect(kit.drumOf({ type: noteTypes.redDrum, flags: tom })).toBe('snare');
      expect(kit.drumOf({ type: noteTypes.yellowDrum, flags: cymbal })).toBe(
        'hihat',
      );
      expect(kit.drumOf({ type: noteTypes.yellowDrum, flags: tom })).toBe(
        'tom1',
      );
      expect(kit.drumOf({ type: noteTypes.blueDrum, flags: cymbal })).toBe(
        'ride',
      );
      expect(kit.drumOf({ type: noteTypes.blueDrum, flags: tom })).toBe('tom2');
      expect(kit.drumOf({ type: noteTypes.greenDrum, flags: cymbal })).toBe(
        'crash',
      );
      expect(kit.drumOf({ type: noteTypes.greenDrum, flags: tom })).toBe(
        'tom3',
      );
    });

    it('puts each tom in the Lane of its cymbal', () => {
      expect(kit.laneOf('kick')).toBe('kick');
      expect(kit.laneOf('snare')).toBe('snare');
      expect(kit.laneOf('hihat')).toBe('yellow');
      expect(kit.laneOf('tom1')).toBe('yellow');
      expect(kit.laneOf('ride')).toBe('blue');
      expect(kit.laneOf('tom2')).toBe('blue');
      expect(kit.laneOf('crash')).toBe('green');
      expect(kit.laneOf('tom3')).toBe('green');
    });

    it('tells the other Drums that share a Lane', () => {
      expect(kit.drumsSharingLane('kick')).toEqual([]);
      expect(kit.drumsSharingLane('snare')).toEqual([]);
      expect(kit.drumsSharingLane('hihat')).toEqual(['tom1']);
      expect(kit.drumsSharingLane('tom1')).toEqual(['hihat']);
      expect(kit.drumsSharingLane('ride')).toEqual(['tom2']);
      expect(kit.drumsSharingLane('tom2')).toEqual(['ride']);
      expect(kit.drumsSharingLane('crash')).toEqual(['tom3']);
      expect(kit.drumsSharingLane('tom3')).toEqual(['crash']);
    });
  });

  describe('4-lane without pro drums', () => {
    const kit = kitFor({ proDrums: false, fiveLaneDrums: false });

    it('round-trips every Drum through type + flags', () => {
      expect(drumsIn(kit)).toEqual(['kick', 'snare', 'tom1', 'tom2', 'tom3']);

      for (const drum of drumsIn(kit)) {
        const code = kit.codeFor(drum);

        expect(code).not.toBeNull();
        expect(kit.drumOf(code!)).toBe(drum);
      }
    });

    it('has no cymbals', () => {
      expect(kit.codeFor('hihat')).toBeNull();
      expect(kit.codeFor('ride')).toBeNull();
      expect(kit.codeFor('crash')).toBeNull();
      expect(kit.drumOf({ type: noteTypes.yellowDrum, flags: cymbal })).toBe(
        null,
      );
      expect(kit.drumOf({ type: noteTypes.yellowDrum, flags: tom })).toBe(
        'tom1',
      );
      expect(kit.drumOf({ type: noteTypes.blueDrum, flags: tom })).toBe('tom2');
      expect(kit.drumOf({ type: noteTypes.greenDrum, flags: tom })).toBe(
        'tom3',
      );
    });

    it('writes each Drum alone in its Lane, with no cymbal Drums', () => {
      expect(kit.laneOf('kick')).toBe('kick');
      expect(kit.laneOf('snare')).toBe('snare');
      expect(kit.laneOf('tom1')).toBe('yellow');
      expect(kit.laneOf('tom2')).toBe('blue');
      expect(kit.laneOf('tom3')).toBe('green');
      expect(kit.laneOf('hihat')).toBeNull();
      expect(kit.laneOf('ride')).toBeNull();
      expect(kit.laneOf('crash')).toBeNull();

      for (const drum of DRUMS) {
        expect(kit.drumsSharingLane(drum)).toEqual([]);
      }
    });
  });

  describe('five-lane', () => {
    const kit = kitFor({ proDrums: false, fiveLaneDrums: true });

    it('round-trips every Drum through type + flags', () => {
      expect(drumsIn(kit)).toEqual([
        'kick',
        'snare',
        'hihat',
        'crash',
        'tom2',
        'tom3',
      ]);

      for (const drum of drumsIn(kit)) {
        const code = kit.codeFor(drum);

        expect(code).not.toBeNull();
        expect(kit.drumOf(code!)).toBe(drum);
      }
    });

    it('always plays yellow on the hihat and blue on tom2', () => {
      expect(kit.drumOf({ type: noteTypes.yellowDrum, flags: tom })).toBe(
        'hihat',
      );
      expect(kit.drumOf({ type: noteTypes.yellowDrum, flags: cymbal })).toBe(
        'hihat',
      );
      expect(kit.drumOf({ type: noteTypes.blueDrum, flags: cymbal })).toBe(
        'tom2',
      );
      expect(kit.drumOf({ type: noteTypes.blueDrum, flags: tom })).toBe('tom2');
      expect(kit.drumOf({ type: noteTypes.greenDrum, flags: cymbal })).toBe(
        'crash',
      );
      expect(kit.drumOf({ type: noteTypes.greenDrum, flags: tom })).toBe(
        'tom3',
      );
      expect(kit.codeFor('ride')).toBeNull();
      expect(kit.codeFor('tom1')).toBeNull();
    });

    it('wins over the pro-drums setting', () => {
      const both = kitFor({ proDrums: true, fiveLaneDrums: true });

      expect(both.drumOf({ type: noteTypes.yellowDrum, flags: tom })).toBe(
        'hihat',
      );
    });

    it('writes yellow only on the hihat, and shares green between crash and tom3', () => {
      expect(kit.laneOf('hihat')).toBe('yellow');
      expect(kit.laneOf('tom2')).toBe('blue');
      expect(kit.laneOf('crash')).toBe('green');
      expect(kit.laneOf('tom3')).toBe('green');
      expect(kit.laneOf('tom1')).toBeNull();
      expect(kit.laneOf('ride')).toBeNull();

      expect(kit.drumsSharingLane('hihat')).toEqual([]);
      expect(kit.drumsSharingLane('tom2')).toEqual([]);
      expect(kit.drumsSharingLane('crash')).toEqual(['tom3']);
      expect(kit.drumsSharingLane('tom3')).toEqual(['crash']);
      expect(kit.drumsSharingLane('tom1')).toEqual([]);
    });
  });
});

describe('notation keys', () => {
  it('maps each Drum to its key', () => {
    expect(notationKey('kick')).toBe('f/4');
    expect(notationKey('snare')).toBe('c/5');
    expect(notationKey('hihat')).toBe('g/5/x2');
    expect(notationKey('ride')).toBe('f/5/x2');
    expect(notationKey('crash')).toBe('a/5/x2');
    expect(notationKey('tom1')).toBe('e/5');
    expect(notationKey('tom2')).toBe('d/5');
    expect(notationKey('tom3')).toBe('a/4');
  });

  it('writes a double kick as a kick on its own key', () => {
    expect(notationKey('kick', true)).toBe('e/4');
    expect(notationKey('kick', false)).toBe('f/4');
    expect(drumForKey('e/4')).toBe('kick');
  });

  it('reads every key back to its Drum', () => {
    for (const drum of DRUMS) {
      expect(drumForKey(notationKey(drum))).toBe(drum);
    }

    expect(drumForKey('b/4')).toBeUndefined();
  });
});

describe('kitForChart', () => {
  it('reads pro drums from the drum type scan-chart worked out for the Chart', () => {
    expect(kitForChart({ drumType: drumTypes.fourLanePro }, false)).toBe(
      kitFor({ proDrums: true, fiveLaneDrums: false }),
    );
    expect(kitForChart({ drumType: drumTypes.fourLane }, false)).toBe(
      kitFor({ proDrums: false, fiveLaneDrums: false }),
    );
  });

  it('is five-lane only when the five-lane setting is on', () => {
    expect(kitForChart({ drumType: drumTypes.fiveLane }, false)).toBe(
      kitFor({ proDrums: true, fiveLaneDrums: false }),
    );
  });

  it('uses the five-lane Kit when the song says five-lane', () => {
    expect(kitForChart({ drumType: drumTypes.fourLanePro }, true)).toBe(
      kitFor({ proDrums: false, fiveLaneDrums: true }),
    );
  });

  it('reads cymbal flags when the drum type is unknown', () => {
    const kit = kitForChart({ drumType: null }, false);

    expect(
      kit.drumOf({ type: noteTypes.blueDrum, flags: noteFlags.cymbal }),
    ).toBe('ride');
  });
});
