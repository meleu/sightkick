import { Drum } from '../../../chart-parser/kit';
import { RenderData, RenderedNote } from '../../../chart-parser/types';
import { NotePos } from './types';

export function samePos(
  a: NotePos | undefined,
  b: NotePos | undefined,
): boolean {
  if (!a || !b) {
    return a === b;
  }

  return a.measureIdx === b.measureIdx && a.noteIdx === b.noteIdx;
}

export function flashClass(el: SVGElement, cls: string): void {
  if (el.classList.contains(cls)) {
    return;
  }

  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), {
    once: true,
  });
}

/** Each drawn note head with the Drum it stands for, if any (a rest has none). */
export function forEachNoteHead(
  { note, headDrums }: RenderedNote,
  cb: (el: SVGElement, drum: Drum | undefined) => void,
): void {
  note.noteHeads.forEach((head, i) => {
    const el = head?.getSVGElement();

    if (el) {
      cb(el, headDrums[i]);
    }
  });
}

export function getScrollParent(
  node: HTMLElement | undefined,
): HTMLElement | undefined {
  let el = node?.parentElement ?? undefined;

  while (el) {
    const { overflowY } = getComputedStyle(el);

    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      el.scrollHeight > el.clientHeight
    ) {
      return el;
    }

    el = el.parentElement ?? undefined;
  }

  return undefined;
}

/**
 * Scrolls `el` to the middle of `container` unless it is already shown inside
 * the container, kept `marginRatio` of the container's height from its top and
 * bottom edges.
 */
export function scrollIntoViewUnlessShown(
  el: HTMLElement,
  container: HTMLElement,
  marginRatio: number,
): void {
  const elRect = el.getBoundingClientRect();
  const parentRect = container.getBoundingClientRect();
  const margin = parentRect.height * marginRatio;
  const outOfView =
    elRect.top < parentRect.top + margin ||
    elRect.bottom > parentRect.bottom - margin;

  if (outOfView) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

/** Whether two drawings of one Drum part break its Measures into the same rows. */
export function haveSameRows(a: RenderData[], b: RenderData[]): boolean {
  const startsRow = (data: RenderData[], index: number) =>
    data[index].yOffset !== data[index - 1]?.yOffset;

  return (
    a.length === b.length &&
    a.every((_, index) => startsRow(a, index) === startsRow(b, index))
  );
}
