import { describe, expect, it } from 'vitest';
import { TextBelow } from '../../../chart-parser/types';
import { TextHighlighter } from './text-highlighter';

function textBelow(startTick: number, endTick: number): TextBelow {
  return {
    element: document.createElementNS('http://www.w3.org/2000/svg', 'g'),
    startTick,
    endTick,
  };
}

/** P for past, A for active, - for still to come. */
function look(texts: TextBelow[]) {
  return texts
    .map(({ element: { classList } }) => {
      const active = classList.contains('vf-below-active');

      if (classList.contains('vf-below-past')) {
        return active ? 'both' : 'P';
      }

      return active ? 'A' : '-';
    })
    .join('');
}

function setup() {
  // Nothing is sung from 960 to 4800.
  const texts = [
    textBelow(0, 480),
    textBelow(480, 960),
    textBelow(4800, 5280),
    textBelow(5280, 5760),
  ];
  const highlighter = new TextHighlighter();

  highlighter.setTexts(texts);

  return {
    highlighter,
    lookAt: (tick: number) => {
      highlighter.follow(tick);

      return look(texts);
    },
    look: () => look(texts),
  };
}

describe('TextHighlighter', () => {
  it('makes each text active from its start to its end, then past', () => {
    const { lookAt } = setup();

    expect(lookAt(-1)).toBe('----');
    expect(lookAt(0)).toBe('A---');
    expect(lookAt(479)).toBe('A---');
    expect(lookAt(480)).toBe('PA--');
    expect(lookAt(5280)).toBe('PPPA');
    expect(lookAt(5760)).toBe('PPPP');
  });

  it('has nothing active in a long gap', () => {
    const { lookAt } = setup();

    expect(lookAt(959)).toBe('PA--');
    expect(lookAt(960)).toBe('PP--');
    expect(lookAt(4799)).toBe('PP--');
    expect(lookAt(4800)).toBe('PPA-');
  });

  it('matches the playhead after seeking either way', () => {
    const { lookAt } = setup();

    expect(lookAt(5300)).toBe('PPPA');
    expect(lookAt(500)).toBe('PA--');
    expect(lookAt(2000)).toBe('PP--');
    expect(lookAt(700)).toBe('PA--');
    expect(lookAt(6000)).toBe('PPPP');
    expect(lookAt(-1)).toBe('----');
  });

  it('never makes a text active that ends as it starts', () => {
    const highlighter = new TextHighlighter();
    const texts = [textBelow(0, 480), textBelow(480, 480), textBelow(480, 960)];

    highlighter.setTexts(texts);
    highlighter.follow(480);

    expect(look(texts)).toBe('PPA');
  });

  it('makes everything look normal again on reset', () => {
    const { highlighter, lookAt, look: current } = setup();

    lookAt(5000);
    highlighter.reset();

    expect(current()).toBe('----');
    expect(lookAt(5000)).toBe('PPA-');
  });

  it('lets go of the old texts when given new ones', () => {
    const { highlighter, lookAt, look: old } = setup();
    const texts = [textBelow(0, 480), textBelow(480, 960)];

    lookAt(500);
    highlighter.setTexts(texts);
    expect(old()).toBe('----');

    highlighter.follow(500);
    expect(old()).toBe('----');
    expect(look(texts)).toBe('PA');
  });

  it('copes with nothing below the staff', () => {
    const highlighter = new TextHighlighter();

    highlighter.setTexts([]);

    expect(() => {
      highlighter.follow(100);
      highlighter.reset();
    }).not.toThrow();
  });
});
