import { TextAbove } from '../../../chart-parser/types';
import { lowerBound } from '../../../lowerBound';
import { ABOVE_ACTIVE_CLASS, ABOVE_PAST_CLASS } from './constants';

/**
 * Makes the Counts or Lyrics follow the playhead. How they look at the
 * playhead and behind it is in classes only, so that it doesn't reach the exported
 * PDF.
 */
export class TextHighlighter {
  /** In order: none starts before the one before it ends. */
  private texts: TextAbove[] = [];
  /** How many of the texts are past. */
  private pastCount = 0;
  private active: TextAbove | undefined;

  setTexts(texts: TextAbove[]): void {
    this.reset();
    this.texts = texts;
  }

  follow(tick: number): void {
    const pastCount = lowerBound(
      this.texts.length,
      (index) => this.texts[index].endTick > tick,
    );
    const next = this.texts.at(pastCount);
    const active = next && next.startTick <= tick ? next : undefined;

    for (let i = this.pastCount; i < pastCount; i++) {
      this.texts[i].element.classList.add(ABOVE_PAST_CLASS);
    }

    for (let i = pastCount; i < this.pastCount; i++) {
      this.texts[i].element.classList.remove(ABOVE_PAST_CLASS);
    }

    if (active !== this.active) {
      this.active?.element.classList.remove(ABOVE_ACTIVE_CLASS);
      active?.element.classList.add(ABOVE_ACTIVE_CLASS);
    }

    this.pastCount = pastCount;
    this.active = active;
  }

  reset(): void {
    this.follow(-Infinity);
  }
}
