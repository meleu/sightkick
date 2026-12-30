import {
  RenderContext,
  Renderer,
  Stave,
  StaveNote,
  TextJustification,
  Formatter,
  Fraction,
  ModifierPosition,
  Beam,
  Dot,
  Barline,
  Tuplet,
  Voice,
  GraceNote,
  GraceNoteGroup,
  Parenthesis,
  Glyph,
  Flow,
} from 'vexflow';
import type { DrumPart } from './drum-part';
import { countsFor, isSameTick } from './counts';
import { Measure, RenderData } from './types';
import { beatsPerMeasure } from './grid';
import { drumForKey } from './kit';

export interface SheetMusicColors {
  note: string;
  stave: string;
}

export type StemDirection = 1 | -1;

/** What the drummer chooses about how the sheet music is drawn. */
export interface SheetMusicOptions {
  showBarNumbers: boolean;
  enableColors: boolean;
  showTempo: boolean;
  showCounts: boolean;
  stemDirection: StemDirection;
}

export const TARGET_ROW_WIDTH = 1200;

const MAX_MEASURES_PER_ROW = 2;
const MIN_MEASURE_WIDTH = 300;
const MEASURE_TRAILING_PAD = 20;
const UNCOLORED_NOTE_CLASS = 'vf-note-uncolored';
const UNCOLORED_ACCENT_CLASS = 'vf-accent-uncolored';
const REST_NOTE_CLASS = 'vf-note-rest';
const REST_KEY = 'b/4';
const ACCENT_SCALE = Flow.NOTATION_FONT_SCALE;
const ACCENT_SCALE_RIGHT = Flow.NOTATION_FONT_SCALE * 0.8;
const COUNT_FONT = 'Arial, sans-serif';
const COUNT_FONT_SIZE = '11px';
const SILENT_COUNT_OPACITY = '0.5';
/**
 * Where things go when Counts are shown, in px. `countY` is their line, down from
 * the stave's own `y`: just above the highest thing a Measure can draw, an accent
 * on a crash. `raise` is how far the tempo and bar number move up to clear them,
 * and how much taller each row gets to make room for that. `headroom` is added
 * above the first row, where what sticks out of the row would cover the credits.
 */
const COUNT_LAYOUT: Record<
  StemDirection,
  { countY: number; raise: number; headroom: number }
> = {
  [-1]: { countY: 6, raise: 32, headroom: 0 },
  [1]: { countY: -44, raise: 36, headroom: 40 },
};

/**
 * Draws a Drum part into `container`. With a `fitRowWidth`, every row is exactly
 * that wide, and a Measure too dense for it is shrunk. Otherwise rows are
 * `TARGET_ROW_WIDTH` wide, and a Measure too dense for one makes it wider. With
 * `showCounts`, rows are taller but Measures and Notes keep their places in them.
 */
export function renderMusic(
  container: HTMLDivElement | undefined,
  drumPart: Pick<DrumPart, 'measures'>,
  colors: SheetMusicColors,
  options: SheetMusicOptions,
  fitRowWidth?: number,
): RenderData[] {
  if (!container) {
    return [];
  }

  container.replaceChildren();

  const { showBarNumbers, showTempo, showCounts, stemDirection } = options;
  const countsHeight = showCounts ? COUNT_LAYOUT[stemDirection].raise : 0;
  const lineHeight =
    (showBarNumbers || (stemDirection === 1 && showTempo) ? 180 : 130) +
    countsHeight;
  const targetWidth = fitRowWidth ?? TARGET_ROW_WIDTH;
  const renderData: RenderData[] = [];
  const widths = drumPart.measures.map((measure) =>
    requiredMeasureWidth(measure, showTempo, stemDirection),
  );
  const rows = packRows(widths, targetWidth);
  let yOffset = 0;

  rows.forEach((rowIndices, rowIndex) => {
    const rowTop = yOffset;
    const rowMin = rowIndices.reduce((sum, index) => sum + widths[index], 0);
    const naturalWidth = Math.max(targetWidth, rowMin);
    const stretch = rowMin > 0 ? naturalWidth / rowMin : 1;
    const scale =
      fitRowWidth === undefined ? 1 : Math.min(1, fitRowWidth / naturalWidth);
    const rowWidth = naturalWidth * scale;
    const headroom =
      showCounts && rowIndex === 0 ? COUNT_LAYOUT[stemDirection].headroom : 0;
    const rowHeight = (lineHeight + headroom) * scale;
    const rowEl = document.createElement('div');

    rowEl.style.position = 'relative';
    rowEl.style.width = `${rowWidth}px`;
    rowEl.style.height = `${rowHeight}px`;
    container.appendChild(rowEl);

    const renderer = new Renderer(rowEl, Renderer.Backends.SVG);
    const context = renderer.getContext();

    context.setFillStyle(colors.note);
    context.setStrokeStyle(colors.note);
    renderer.resize(rowWidth, rowHeight);

    if (scale !== 1) {
      context.scale(scale, scale);
    }

    const svgEl = rowEl.querySelector('svg');

    if (svgEl) {
      svgEl.style.overflow = 'visible';
      svgEl.style.display = 'block';
    }

    let x = 0;

    rowIndices.forEach((index) => {
      const measure = drumPart.measures[index];
      const measureWidth = widths[index] * stretch;
      const { stave, renderedNotes } = renderMeasure(
        context,
        measure,
        index,
        x,
        (stemDirection === 1 ? 10 : 0) + countsHeight + headroom,
        measureWidth,
        index === drumPart.measures.length - 1,
        colors,
        options,
      );

      renderData[index] = {
        measure,
        stave,
        renderedNotes,
        yOffset: rowTop,
        scale,
      };
      x += measureWidth;
    });

    yOffset += rowHeight;
  });

  return renderData;
}

/** Where a Measure is on the sheet music, with room for its Notes, in px. */
export function measureBox({ stave, yOffset, scale }: RenderData) {
  return {
    top: yOffset + stave.getY() * scale,
    left: stave.getX() * scale,
    width: stave.getWidth() * scale,
    height: (stave.getHeight() + 30) * scale,
  };
}

export function packRows(
  widths: number[],
  rowWidth: number = TARGET_ROW_WIDTH,
): number[][] {
  const rows: number[][] = [];
  let current: number[] = [];
  let accumulated = 0;

  widths.forEach((width, index) => {
    if (
      current.length > 0 &&
      (current.length >= MAX_MEASURES_PER_ROW || accumulated + width > rowWidth)
    ) {
      rows.push(current);
      current = [];
      accumulated = 0;
    }

    current.push(index);
    accumulated += width;
  });

  if (current.length > 0) {
    rows.push(current);
  }

  return rows;
}

function staveHeaderOffset(
  stave: Stave,
  measure: Measure,
  showTempo: boolean,
): number {
  if (measure.hasClef) {
    stave.addClef('percussion');
  }

  if (measure.sigChange) {
    stave.addTimeSignature(`${measure.timeSig[0]}/${measure.timeSig[1]}`);
  }

  if (showTempo && measure.tempo) {
    stave.setTempo(measure.tempo, 0);
  }

  stave.format();

  return stave.getNoteStartX() - stave.getX();
}

function requiredMeasureWidth(
  measure: Measure,
  showTempo: boolean,
  stemDirection: StemDirection,
): number {
  const headerOffset = staveHeaderOffset(
    new Stave(0, 0, TARGET_ROW_WIDTH),
    measure,
    showTempo,
  );
  const { voice } = buildVoice(measure, stemDirection);
  const formatter = new Formatter().joinVoices([voice]);
  const minNoteWidth = formatter.preCalculateMinTotalWidth([voice]);
  const content = Number.isFinite(minNoteWidth) ? minNoteWidth : 0;

  return Math.max(
    MIN_MEASURE_WIDTH,
    headerOffset + content + MEASURE_TRAILING_PAD,
  );
}

function buildVoice(measure: Measure, stemDirection: StemDirection) {
  const tupletGroups = new Map<number, StaveNote[]>();
  const staveNotes = measure.notes.map((note) => {
    const isMeasureRest = note.isRest && measure.notes.length === 1;
    const staveNote = new StaveNote({
      keys: note.isRest ? [REST_KEY] : note.notes,
      duration: `${note.duration}${'d'.repeat(note.dots)}${
        note.isRest ? 'r' : ''
      }`,
      align_center: isMeasureRest,
      stem_direction: stemDirection,
    });

    if (note.dots > 0) {
      Dot.buildAndAttach([staveNote], {
        all: true,
      });
    }

    if (note.graceNotes?.length) {
      const graceNotes = note.graceNotes.map(
        (keys) =>
          new GraceNote({
            keys,
            duration: '8',
            slash: true,
            stem_direction: stemDirection,
          }),
      );
      const graceGroup = new GraceNoteGroup(graceNotes, true);

      if (graceNotes.length > 1) {
        graceGroup.beamNotes();
      }

      staveNote.addModifier(graceGroup, 0);
    }

    if (!note.isRest && note.ghosts?.length) {
      staveNote.keys.forEach((key, keyIndex) => {
        if (note.ghosts?.includes(key)) {
          staveNote.addModifier(
            new Parenthesis(ModifierPosition.LEFT),
            keyIndex,
          );
          staveNote.addModifier(
            new Parenthesis(ModifierPosition.RIGHT),
            keyIndex,
          );
        }
      });
    }

    if (note.tupletId !== undefined) {
      const group = tupletGroups.get(note.tupletId) ?? [];

      group.push(staveNote);
      tupletGroups.set(note.tupletId, group);
    }

    return staveNote;
  });
  const tuplets = measure.tuplets
    .filter((meta) => (tupletGroups.get(meta.id)?.length ?? 0) > 1)
    .map(
      (meta) =>
        new Tuplet(tupletGroups.get(meta.id) as StaveNote[], {
          num_notes: meta.numNotes,
          notes_occupied: meta.notesOccupied,
          ratioed: false,
          location: stemDirection,
        }),
    );
  const voice = new Voice({
    num_beats: measure.timeSig[0],
    beat_value: measure.timeSig[1],
  })
    .setStrict(false)
    .addTickables(staveNotes);
  const beams = Beam.generateBeams(staveNotes, {
    flat_beams: true,
    stem_direction: stemDirection,
    groups: measure.isCompound
      ? [new Fraction(3, measure.timeSig[1])]
      : undefined,
  });

  return { voice, beams, tuplets, staveNotes };
}

function noteClassFor(key: string, enableColors: boolean): string | undefined {
  const drum = drumForKey(key);

  if (!drum) {
    return undefined;
  }

  return enableColors ? `vf-note-${drum}` : UNCOLORED_NOTE_CLASS;
}

function accentClassFor(
  key: string | undefined,
  enableColors: boolean,
): string {
  const drum = key ? drumForKey(key) : undefined;

  return enableColors && drum ? `vf-accent-${drum}` : UNCOLORED_ACCENT_CLASS;
}

function applyNoteClasses(staveNotes: StaveNote[], enableColors: boolean) {
  staveNotes.forEach((staveNote) => {
    if (staveNote.isRest()) {
      staveNote.noteHeads.forEach(
        (noteHead) => noteHead?.getSVGElement()?.classList.add(REST_NOTE_CLASS),
      );

      return;
    }

    staveNote.getKeys().forEach((key, keyIndex) => {
      const noteClass = noteClassFor(key, enableColors);

      if (noteClass) {
        staveNote.noteHeads[keyIndex]
          ?.getSVGElement()
          ?.classList.add(noteClass);
      }
    });
  });
}

function drawAccentGlyph(
  context: RenderContext,
  x: number,
  y: number,
  originX: number,
  originY: number,
  scale: number,
  accentClass: string,
  noteColor: string,
) {
  const glyph = new Glyph('articAccentAbove', scale);

  glyph.setOrigin(originX, originY);

  const group = context.openGroup('accent') as SVGGElement;

  group.classList.add(accentClass);
  context.setFillStyle(noteColor);
  context.setStrokeStyle(noteColor);
  glyph.render(context, x, y);
  context.closeGroup();
}

function drawAccents(
  context: RenderContext,
  stave: Stave,
  measure: Measure,
  staveNotes: StaveNote[],
  enableColors: boolean,
  noteColor: string,
  stemDirection: StemDirection,
) {
  const gap = stave.getSpacingBetweenLines();
  const topLineY = stave.getYForLine(0);

  context.save();

  staveNotes.forEach((staveNote, index) => {
    const note = measure.notes[index];

    if (!note.accents?.length) {
      return;
    }

    const ys = staveNote.getYs();
    const wholeChord = note.notes.every((key) => note.accents?.includes(key));

    if (wholeChord) {
      const x = centerX(staveNote);
      const accentClass = accentClassFor(
        note.notes.length === 1 ? note.notes[0] : undefined,
        enableColors,
      );
      const topY =
        stemDirection === 1
          ? Math.min(...ys, topLineY, staveNote.getStemExtents().topY)
          : Math.min(...ys, topLineY);

      drawAccentGlyph(
        context,
        x,
        topY - gap,
        0.5,
        1,
        ACCENT_SCALE,
        accentClass,
        noteColor,
      );

      return;
    }

    note.accents.forEach((key) => {
      const keyIndex = note.notes.indexOf(key);

      if (keyIndex < 0) {
        return;
      }

      const { x } = staveNote.getModifierStartXY(
        ModifierPosition.RIGHT,
        keyIndex,
        { forceFlagRight: true },
      );

      drawAccentGlyph(
        context,
        x + gap / 2,
        ys[keyIndex],
        0.2,
        0.5,
        ACCENT_SCALE_RIGHT,
        accentClassFor(key, enableColors),
        noteColor,
      );
    });
  });

  context.restore();
}

/** The x of the centre of a note head or rest. */
function centerX(staveNote: StaveNote): number {
  return staveNote.getModifierStartXY(ModifierPosition.ABOVE, 0).x;
}

/**
 * Where a tick of a Measure is: on the note or rest drawn there, or in
 * proportion between the ones around it. A lone rest marks no position, so a
 * fully silent Measure is spread evenly instead.
 */
function countX(
  tick: number,
  stave: Stave,
  measure: Measure,
  staveNotes: StaveNote[],
): number {
  const { startTick, endTick, notes } = measure;
  const noteEndX = stave.getNoteEndX();

  if (notes.every(({ isRest }) => isRest)) {
    const noteStartX = stave.getNoteStartX();
    const beatTicks = (endTick - startTick) / beatsPerMeasure(measure);

    return (
      noteStartX +
      ((tick - startTick + beatTicks / 2) / (endTick - startTick)) *
        (noteEndX - noteStartX)
    );
  }

  const places = notes.map((note, index) => ({
    tick: note.tick,
    x: centerX(staveNotes[index]),
  }));
  const drawn = places.find((place) => isSameTick(place.tick, tick));

  if (drawn) {
    return drawn.x;
  }

  const before = places.filter((place) => place.tick < tick).at(-1) ?? {
    tick: startTick,
    x: stave.getNoteStartX(),
  };
  const after = places.find((place) => place.tick > tick) ?? {
    tick: endTick,
    x: noteEndX,
  };

  return (
    before.x +
    ((tick - before.tick) / (after.tick - before.tick)) * (after.x - before.x)
  );
}

/**
 * Writes the Counts of a Measure on one line. Their look is in SVG attributes,
 * not in a stylesheet, so that it reaches the exported PDF.
 */
function drawCounts(
  context: RenderContext,
  stave: Stave,
  measure: Measure,
  staveNotes: StaveNote[],
  noteColor: string,
  y: number,
) {
  context.save();
  context.setFillStyle(noteColor);

  countsFor(measure).forEach(({ tick, text, kind }) => {
    context.setFont(
      COUNT_FONT,
      COUNT_FONT_SIZE,
      kind === 'number' ? 'bold' : 'normal',
    );

    const group = context.openGroup('count') as SVGGElement;

    group.setAttribute('text-anchor', 'middle');

    if (kind === 'silentNumber') {
      group.setAttribute('opacity', SILENT_COUNT_OPACITY);
    }

    context.fillText(text, countX(tick, stave, measure, staveNotes), y);
    context.closeGroup();
  });

  context.restore();
}

function renderMeasure(
  context: RenderContext,
  measure: Measure,
  index: number,
  xOffset: number,
  yOffset: number,
  width: number,
  endMeasure: boolean,
  colors: SheetMusicColors,
  {
    showBarNumbers,
    enableColors,
    showTempo,
    showCounts,
    stemDirection,
  }: SheetMusicOptions,
) {
  const stave = new Stave(xOffset, yOffset, width);
  const textYOffset =
    (stemDirection === 1 ? -45 : 0) -
    (showCounts ? COUNT_LAYOUT[stemDirection].raise : 0);

  if (endMeasure) {
    stave.setEndBarType(Barline.type.END);
  }

  if (measure.hasClef) {
    stave.addClef('percussion');
  }

  if (measure.sigChange) {
    stave.addTimeSignature(`${measure.timeSig[0]}/${measure.timeSig[1]}`);
  }

  if (showTempo && measure.tempo) {
    stave.setTempo(measure.tempo, textYOffset);
  }

  if (showBarNumbers) {
    stave.setText(`${index + 1}`, ModifierPosition.ABOVE, {
      justification: TextJustification.LEFT,
      shift_y: textYOffset,
    });
  }

  stave
    .setStyle({
      fillStyle: colors.stave,
      strokeStyle: colors.stave,
    })
    .setContext(context)
    .draw();

  const { voice, beams, tuplets, staveNotes } = buildVoice(
    measure,
    stemDirection,
  );
  const headerOffset = stave.getNoteStartX() - stave.getX();

  new Formatter()
    .joinVoices([voice])
    .format([voice], Math.max(1, width - headerOffset - MEASURE_TRAILING_PAD));
  voice.draw(context, stave);
  beams.forEach((beam) => {
    beam.setContext(context).draw();
  });
  tuplets.forEach((tuplet) => {
    tuplet.setContext(context).draw();
  });

  applyNoteClasses(staveNotes, enableColors);
  drawAccents(
    context,
    stave,
    measure,
    staveNotes,
    enableColors,
    colors.note,
    stemDirection,
  );

  if (showCounts) {
    drawCounts(
      context,
      stave,
      measure,
      staveNotes,
      colors.note,
      stave.getY() + COUNT_LAYOUT[stemDirection].countY,
    );
  }

  const renderedNotes = staveNotes.map((staveNote, i) => ({
    tick: measure.notes[i].tick,
    note: staveNote,
    headDrums: staveNote.getKeys().map((key) => drumForKey(key)),
    accents: measure.notes[i].accents,
    ghosts: measure.notes[i].ghosts,
  }));

  return { stave, renderedNotes };
}
