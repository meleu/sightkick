import { describe, expect, it } from 'vitest';
import { measureClickIntent, resolveModePolicy } from './modes';

const practice = resolveModePolicy('practice');
const perform = resolveModePolicy('perform');

describe('mode policy', () => {
  it('allows editing in Practice mode', () => {
    expect(practice.editing).toBe(true);
  });

  it('does not allow editing in Perform mode', () => {
    expect(perform.editing).toBe(false);
  });
});

describe('measureClickIntent', () => {
  it('loops a Measure in Practice mode while looping is on', () => {
    expect(
      measureClickIntent(practice, { isLooping: true, isDev: false }),
    ).toBe('loop');
  });

  it('plays from a Measure in Practice mode once looping is off', () => {
    expect(
      measureClickIntent(practice, { isLooping: false, isDev: false }),
    ).toBe('play-from-here');
  });

  it('loops a Measure in Practice mode for a developer while looping is on', () => {
    expect(measureClickIntent(practice, { isLooping: true, isDev: true })).toBe(
      'loop',
    );
  });

  it('plays from a Measure in Perform mode for a developer', () => {
    expect(measureClickIntent(perform, { isLooping: false, isDev: true })).toBe(
      'play-from-here',
    );
  });

  it('ignores a Measure click in Perform mode', () => {
    expect(
      measureClickIntent(perform, { isLooping: false, isDev: false }),
    ).toBeUndefined();
  });

  it('edits a Measure in Practice mode while editing is on', () => {
    expect(
      measureClickIntent(practice, {
        isLooping: true,
        isDev: false,
        isEditing: true,
      }),
    ).toBe('edit');
  });

  it('never edits a Measure in Perform mode', () => {
    expect(
      measureClickIntent(perform, {
        isLooping: false,
        isDev: true,
        isEditing: true,
      }),
    ).toBe('play-from-here');
  });
});
