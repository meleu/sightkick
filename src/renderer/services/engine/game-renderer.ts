import { DrumPart } from '../../../chart-parser/drum-part';
import { Drum } from '../../../chart-parser/kit';
import { measureBox } from '../../../chart-parser/renderer';
import { RenderData, RenderedNote } from '../../../chart-parser/types';
import { PlayheadStyle, SheetFit } from '../../types';
import { getCursorX, getNoteSvg } from './cursor-geometry';
import {
  ActiveNote,
  GameRendererContext,
  GameRendererRefs,
  IsHit,
  NotePos,
} from './types';
import {
  ACTIVE_CLASS,
  FOCUS_MARGIN_RATIO,
  HIT_CLASS,
  MISS_CLASS,
  MISSED_CLASS,
  POP_CLASS,
} from './constants';
import {
  flashClass,
  forEachNoteHead,
  getScrollParent,
  samePos,
  scrollIntoViewUnlessShown,
} from './helpers';
import { TextHighlighter } from './text-highlighter';

export class GameRenderer {
  private textHighlighter = new TextHighlighter();
  private drumPart: DrumPart | undefined;
  private renderData: RenderData[] = [];
  private playheadStyle: PlayheadStyle = 'Cursor';
  private cursorEl: HTMLElement | undefined;
  private cursorShown = false;
  private cursorHeight = -1;
  private highlightEls: (HTMLElement | undefined)[] = [];
  private scrollContainer: HTMLElement | undefined;
  private measureIdx = -1;
  /**
   * The Measure the sheet last scrolled to. It outlives reset(), so redrawing
   * the sheet after an edit doesn't pull it back to the playhead's Measure.
   */
  private scrolledIdx = -1;
  private nextScroll: ScrollBehavior = 'smooth';
  private fit: SheetFit | undefined;
  private activePos: NotePos | undefined;
  private coloredPos: NotePos | undefined;
  private activeEls: SVGElement[] = [];
  private filledEls = new Set<SVGElement>();

  constructor(private isHit: IsHit) {}

  setContext(context: GameRendererContext, isPlaying = false): void {
    const renderDataChanged = this.renderData !== context.renderData;

    // The same Drum part drawn with other settings can have taller or shorter
    // rows, which can move the playhead's Measure out of view. It is brought back
    // at once, without showing the sheet scroll.
    if (renderDataChanged && isPlaying && this.drumPart === context.drumPart) {
      this.scrolledIdx = -1;
      this.nextScroll = 'instant';
    }

    this.drumPart = context.drumPart;
    this.renderData = context.renderData;

    if (renderDataChanged) {
      this.textHighlighter.setTexts(
        context.renderData.flatMap(({ textsBelow }) => textsBelow),
      );
      this.reset();
    }
  }

  setSettings(playheadStyle: PlayheadStyle): void {
    this.playheadStyle = playheadStyle;
    this.activePos = undefined;
    this.coloredPos = undefined;

    if (this.measureIdx >= 0) {
      this.updateHighlight(this.measureIdx);
    }
  }

  setRefs(refs: GameRendererRefs): void {
    this.cursorEl = refs.cursorEl;
    this.highlightEls = refs.highlightEls;

    // Fitted to another screen, the sheet is left scrolled to some other
    // Measure, so it has to find the playhead's Measure again.
    if (refs.fit !== this.fit) {
      this.fit = refs.fit;
      this.scrolledIdx = -1;
    }

    this.scrollContainer = undefined;
    this.reset();
  }

  render(drumPartSeconds: number, tick: number): void {
    this.syncMeasure(tick);
    this.syncActiveNote(tick);
    this.textHighlighter.follow(tick);
    this.updateCursor(drumPartSeconds);
  }

  paintHit(pos: NotePos, drums: Drum[]): void {
    const rendered =
      this.renderData[pos.measureIdx]?.renderedNotes[pos.noteIdx];

    if (!rendered) {
      return;
    }

    forEachNoteHead(rendered, (el, drum) => {
      if (!drum || !drums.includes(drum)) {
        return;
      }

      el.classList.remove(MISSED_CLASS);
      el.classList.add(HIT_CLASS);
      this.filledEls.add(el);
      flashClass(el, POP_CLASS);
    });
  }

  reset(): void {
    this.measureIdx = -1;
    this.activePos = undefined;
    this.coloredPos = undefined;
    this.scrollContainer = undefined;
    this.cursorShown = false;
    this.cursorHeight = -1;
    this.activeEls.forEach((el) => el.classList.remove(ACTIVE_CLASS));
    this.activeEls = [];
    this.filledEls.forEach((el) =>
      el.classList.remove(HIT_CLASS, MISSED_CLASS),
    );
    this.filledEls.clear();
    this.textHighlighter.reset();
  }

  private syncMeasure(tick: number): void {
    const idx = this.drumPart?.measureIndexAt(tick);

    if (idx === undefined || idx === this.measureIdx) {
      return;
    }

    this.measureIdx = idx;
    this.updateHighlight(idx);
    this.updateScroll(idx);
  }

  private syncActiveNote(tick: number): void {
    const pos = this.locateActiveNote(tick);

    if (samePos(pos, this.activePos)) {
      return;
    }

    this.activePos = pos;

    const target = pos ? this.toActiveNote(pos) : undefined;

    this.applyActive(target);
    this.applyColoring(target);
  }

  private locateActiveNote(tick: number): NotePos | undefined {
    const mIdx = this.measureIdx;

    if (mIdx < 0) {
      return undefined;
    }

    const notes = this.renderData[mIdx]?.renderedNotes;

    if (!notes) {
      return undefined;
    }

    let nIdx =
      this.activePos?.measureIdx === mIdx ? this.activePos.noteIdx : -1;

    while (nIdx + 1 < notes.length && notes[nIdx + 1].tick <= tick) {
      nIdx++;
    }

    while (nIdx >= 0 && notes[nIdx].tick > tick) {
      nIdx--;
    }

    return nIdx < 0 ? undefined : { measureIdx: mIdx, noteIdx: nIdx };
  }

  private toActiveNote(pos: NotePos): ActiveNote | undefined {
    const note =
      this.renderData[pos.measureIdx].renderedNotes[pos.noteIdx].note;
    const noteHeadEls = getNoteSvg(note);

    return noteHeadEls.length === 0 ? undefined : { ...pos, noteHeadEls };
  }

  private applyActive(target: ActiveNote | undefined): void {
    this.activeEls.forEach((el) => el.classList.remove(ACTIVE_CLASS));
    this.activeEls = target?.noteHeadEls ?? [];
    this.activeEls.forEach((el) => el.classList.add(ACTIVE_CLASS));
  }

  private applyColoring(target: ActiveNote | undefined): void {
    const clearAll = () => {
      this.filledEls.forEach((el) => {
        el.classList.remove(HIT_CLASS, MISSED_CLASS);
      });
      this.filledEls.clear();
    };

    if (!target) {
      clearAll();
      this.coloredPos = undefined;

      return;
    }

    const { measureIdx, noteIdx } = target;
    const curNotes = this.renderData[measureIdx].renderedNotes;
    const prev = this.coloredPos;
    const isBackward =
      prev !== undefined &&
      (measureIdx < prev.measureIdx ||
        (measureIdx === prev.measureIdx && noteIdx < prev.noteIdx));
    const flashMisses = !isBackward;
    const colorNote = (
      el: SVGElement,
      tick: number,
      drum: Drum | undefined,
      isRest: boolean,
    ) => {
      const hit = drum !== undefined && this.isHit(tick, drum);

      el.classList.remove(hit ? MISSED_CLASS : HIT_CLASS);
      el.classList.add(hit ? HIT_CLASS : MISSED_CLASS);
      this.filledEls.add(el);

      if (flashMisses && !hit && !isRest) {
        flashClass(el, MISS_CLASS);
      }
    };
    const colorRendered = (rendered: RenderedNote) =>
      forEachNoteHead(rendered, (el, drum) =>
        colorNote(el, rendered.tick, drum, rendered.note.isRest()),
      );

    if (isBackward) {
      clearAll();

      for (let m = 0; m < measureIdx; m++) {
        this.renderData[m]?.renderedNotes.forEach(colorRendered);
      }

      for (let i = 0; i < noteIdx; i++) {
        colorRendered(curNotes[i]);
      }

      const activeRendered = curNotes[noteIdx];

      if (activeRendered) {
        forEachNoteHead(activeRendered, (el, drum) => {
          if (drum && this.isHit(activeRendered.tick, drum)) {
            el.classList.add(HIT_CLASS);
            this.filledEls.add(el);
          }
        });
      }
    } else {
      const fromMeasure = prev?.measureIdx ?? 0;
      const fromNote = prev?.noteIdx ?? 0;

      if (fromMeasure === measureIdx) {
        for (let i = fromNote; i < noteIdx; i++) {
          colorRendered(curNotes[i]);
        }
      } else {
        const prevMeasureNotes =
          this.renderData[fromMeasure]?.renderedNotes ?? [];

        for (let i = fromNote; i < prevMeasureNotes.length; i++) {
          colorRendered(prevMeasureNotes[i]);
        }

        for (let m = fromMeasure + 1; m < measureIdx; m++) {
          this.renderData[m]?.renderedNotes.forEach(colorRendered);
        }

        for (let i = 0; i < noteIdx; i++) {
          colorRendered(curNotes[i]);
        }
      }
    }

    this.coloredPos = { measureIdx, noteIdx };
  }

  private updateHighlight(index: number): void {
    this.highlightEls.forEach((el, i) => {
      if (!el) {
        return;
      }

      const on = this.playheadStyle === 'Measure' && i === index;

      el.style.backgroundColor = on ? 'var(--color-accent-soft-bg)' : '';
      el.style.border = on ? '2px solid var(--color-accent-bright)' : '';
      el.toggleAttribute('data-current', on);
    });
  }

  private updateCursor(drumPartSeconds: number): void {
    const el = this.cursorEl;

    if (!el) {
      return;
    }

    const measureData = this.renderData[this.measureIdx];

    if (this.playheadStyle !== 'Cursor' || !this.drumPart || !measureData) {
      el.style.display = 'none';
      this.cursorShown = false;

      return;
    }

    const x =
      getCursorX(drumPartSeconds, this.drumPart, measureData) *
      measureData.scale;
    const { top: y, height } = measureBox(measureData);

    el.style.transform = `translate3d(${x}px, ${y}px, 0) translateX(-50%)`;

    if (height !== this.cursorHeight) {
      el.style.height = `${height}px`;
      this.cursorHeight = height;
    }

    if (!this.cursorShown) {
      el.style.display = '';
      this.cursorShown = true;
    }
  }

  private updateScroll(index: number): void {
    if (index === this.scrolledIdx) {
      return;
    }

    const el = this.highlightEls[index];

    if (!el) {
      return;
    }

    this.scrolledIdx = index;

    const container =
      this.scrollContainer ?? (this.scrollContainer = getScrollParent(el));

    if (!container) {
      return;
    }

    scrollIntoViewUnlessShown(
      el,
      container,
      FOCUS_MARGIN_RATIO,
      this.nextScroll,
    );
    this.nextScroll = 'smooth';
  }
}
