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
import type { Lyric } from './lyrics';
import { layOutLyrics } from './lyrics-layout';
import { Measure, RenderData, TextBelow } from './types';
import { beatsPerMeasure } from './grid';
import { drumForKey } from './kit';

export interface SheetMusicColors {
  note: string;
  stave: string;
}

export type StemDirection = 1 | -1;

/** What the drummer can have written below the staff. */
export const BELOW_STAFF = ['nothing', 'counts', 'lyrics'] as const;

export type BelowStaff = (typeof BELOW_STAFF)[number];

/** What the drummer chooses about how the sheet music is drawn. */
export interface SheetMusicOptions {
  showBarNumbers: boolean;
  enableColors: boolean;
  showTempo: boolean;
  belowStaff: BelowStaff;
  stemDirection: StemDirection;
}

/** What drawing the sheet music needs of a Drum part. */
type SheetDrumPart = Pick<DrumPart, 'measures' | 'measureIndexOfNote'>;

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
const BELOW_STAFF_FONT = 'Arial, sans-serif';
const BELOW_STAFF_FONT_SIZE = 11;
const SILENT_COUNT_OPACITY = '0.5';
/**
 * How far below the bottom line of the staff Counts and Lyrics are written, in px.
 * With stems down, it clears kicks in 64ths and in triplets of 32nds. With stems up,
 * it clears double kicks, though a rest among fast kicks can reach lower.
 */
const BELOW_STAFF_GAP: Record<StemDirection, number> = { [-1]: 65, [1]: 20 };
/** How far Counts and Lyrics reach below the line they are written on, in px. */
const BELOW_STAFF_DESCENT = 3;
const ROW_HEIGHT = 130;
/** With marks that need more room above the staff. */
const TALL_ROW_HEIGHT = 180;

/**
 * How far the highest thing a row can draw sticks out above it, in px: a tempo mark
 * or bar number, or without them and with stems up, an accent on a 64th.
 */
function rowOverhang(stemDirection: StemDirection, isTallRow: boolean) {
  if (stemDirection === -1) {
    return 4;
  }

  return isTallRow ? 40 : 31;
}

/**
 * Draws a Drum part into `container`. With a `fitRowWidth`, every row is exactly
 * that wide, and a Measure too dense for it is shrunk. Otherwise rows are
 * `TARGET_ROW_WIDTH` wide, and a Measure too dense for one makes it wider. With
 * something below the staff, rows may get taller, but only at the bottom. `lyrics`
 * are those of the whole Chart.
 */
export function renderMusic(
  container: HTMLDivElement | undefined,
  drumPart: SheetDrumPart,
  lyrics: Lyric[],
  colors: SheetMusicColors,
  options: SheetMusicOptions,
  fitRowWidth?: number,
): RenderData[] {
  if (!container) {
    return [];
  }

  container.replaceChildren();

  const { showBarNumbers, showTempo, stemDirection } = options;
  // A Song with no Lyrics needs no room for them.
  const belowStaff =
    options.belowStaff === 'lyrics' && lyrics.length === 0
      ? 'nothing'
      : options.belowStaff;
  const isTallRow = showBarNumbers || (stemDirection === 1 && showTempo);
  const lineHeight = isTallRow ? TALL_ROW_HEIGHT : ROW_HEIGHT;
  const staveY = stemDirection === 1 ? 10 : 0;
  const textBottom =
    belowStaff === 'nothing'
      ? undefined
      : textBaseline(new Stave(0, staveY, 0), stemDirection) +
        BELOW_STAFF_DESCENT;
  const targetWidth = fitRowWidth ?? TARGET_ROW_WIDTH;
  const renderData: RenderData[] = [];
  const widths = drumPart.measures.map((measure) =>
    requiredMeasureWidth(measure, showTempo, stemDirection),
  );
  const rows = packRows(widths, targetWidth).map((rowIndices) => {
    const rowMin = rowIndices.reduce((sum, index) => sum + widths[index], 0);
    const naturalWidth = Math.max(targetWidth, rowMin);

    return {
      rowIndices,
      naturalWidth,
      stretch: rowMin > 0 ? naturalWidth / rowMin : 1,
      scale:
        fitRowWidth === undefined ? 1 : Math.min(1, fitRowWidth / naturalWidth),
    };
  });
  const sung = lyricsByMeasure(lyrics, drumPart);
  let yOffset = 0;

  rows.forEach(({ rowIndices, naturalWidth, stretch, scale }, rowIndex) => {
    const rowTop = yOffset;
    const rowWidth = naturalWidth * scale;
    // The next row may be shrunk less than this one, and so stick out further.
    const nextScale = rows[rowIndex + 1]?.scale ?? scale;
    const roomForText =
      textBottom === undefined
        ? 0
        : textBottom * scale +
          rowOverhang(stemDirection, isTallRow) * nextScale;
    const rowHeight = Math.max(lineHeight * scale, roomForText);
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
      const { stave, renderedNotes, counts } = renderMeasure(
        context,
        measure,
        index,
        x,
        staveY,
        measureWidth,
        index === drumPart.measures.length - 1,
        colors,
        { ...options, belowStaff },
      );

      renderData[index] = {
        measure,
        stave,
        renderedNotes,
        textsBelow: counts,
        textBottom,
        yOffset: rowTop,
        scale,
      };
      x += measureWidth;
    });

    if (belowStaff === 'lyrics') {
      const drawn = drawLyrics(
        context,
        rowIndices.flatMap((index) =>
          lyricPlaces(sung[index], renderData[index]),
        ),
        naturalWidth,
        colors.note,
        textBaseline(renderData[rowIndices[0]].stave, stemDirection),
      );

      rowIndices.forEach((index) => {
        renderData[index].textsBelow = drawn.splice(0, sung[index].length);
      });
    }

    yOffset += rowHeight;
  });
  removeOverlaps(renderData.flatMap(({ textsBelow }) => textsBelow));

  return renderData;
}

/**
 * Ends each text below the staff no later than the next one starts. Where a time
 * signature cuts a Measure short, the Counts it is still drawn with come after the
 * next Measure's start, so they are moved back to it and never become current.
 */
function removeOverlaps(texts: TextBelow[]) {
  let nextStart = Infinity;

  for (let i = texts.length - 1; i >= 0; i--) {
    const text = texts[i];

    text.startTick = Math.min(text.startTick, nextStart);
    text.endTick = Math.min(text.endTick, nextStart);
    nextStart = text.startTick;
  }
}

/** The y of the line that Counts and Lyrics are written on. */
function textBaseline(stave: Stave, stemDirection: StemDirection) {
  const bottomLineY = stave.getYForLine(stave.getNumLines() - 1);

  return bottomLineY + BELOW_STAFF_GAP[stemDirection];
}

/**
 * Where a Measure is on the sheet music, with room for its Notes and for the line
 * of Counts or Lyrics, in px.
 */
export function measureBox({ stave, yOffset, scale, textBottom }: RenderData) {
  const notesBottom = stave.getY() + stave.getHeight() + 30;
  const bottom = Math.max(notesBottom, textBottom ?? 0);

  return {
    top: yOffset + stave.getY() * scale,
    left: stave.getX() * scale,
    width: stave.getWidth() * scale,
    height: (bottom - stave.getY()) * scale,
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

/** A lone rest is centred, so it marks no position in its Measure. */
function isFullySilent({ notes }: Measure): boolean {
  return notes.every(({ isRest }) => isRest);
}

/**
 * Where a tick of a Measure is: on the note or rest drawn there, or in
 * proportion between the ones around it. In a fully silent Measure, it is in
 * proportion across the whole note area.
 */
function tickX(
  tick: number,
  stave: Stave,
  measure: Measure,
  staveNotes: StaveNote[],
): number {
  const { startTick, endTick } = measure;
  const notes = isFullySilent(measure) ? [] : measure.notes;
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
    x: stave.getNoteEndX(),
  };

  return (
    before.x +
    ((tick - before.tick) / (after.tick - before.tick)) * (after.x - before.x)
  );
}

/**
 * Writes the Counts of a Measure on one line. Their normal look is in SVG
 * attributes, not in a stylesheet, so that it reaches the exported PDF.
 */
function drawCounts(
  context: RenderContext,
  stave: Stave,
  measure: Measure,
  staveNotes: StaveNote[],
  noteColor: string,
  y: number,
): TextBelow[] {
  context.save();
  context.setFillStyle(noteColor);

  // Without notes to stand under, each number goes in the middle of its Beat.
  const shift = isFullySilent(measure)
    ? (measure.endTick - measure.startTick) / beatsPerMeasure(measure) / 2
    : 0;
  const drawn = countsFor(measure).map(({ tick, text, kind }) => {
    context.setFont(
      BELOW_STAFF_FONT,
      `${BELOW_STAFF_FONT_SIZE}px`,
      kind === 'number' ? 'bold' : 'normal',
    );

    const group = context.openGroup('count') as SVGGElement;

    group.setAttribute('text-anchor', 'middle');

    if (kind === 'silentNumber') {
      group.setAttribute('opacity', SILENT_COUNT_OPACITY);
    }

    context.fillText(text, tickX(tick + shift, stave, measure, staveNotes), y);
    context.closeGroup();

    return { element: group, startTick: tick, endTick: measure.endTick };
  });

  context.restore();

  return drawn;
}

interface LyricPlace {
  text: string;
  startTick: number;
  /** When it is past if nothing is sung before then. */
  endTick: number;
  /** Where it is sung, before making room for the ones around it. */
  x: number;
}

/**
 * The Lyrics sung in each Measure. One charted just before a barline goes in the
 * Measure after it, as its Note does. Those after the last Measure are left out.
 */
function lyricsByMeasure(lyrics: Lyric[], drumPart: SheetDrumPart): Lyric[][] {
  const sung = drumPart.measures.map((): Lyric[] => []);

  lyrics.forEach((lyric) => {
    const index = drumPart.measureIndexOfNote(lyric.tick);

    if (index !== undefined) {
      sung[index].push(lyric);
    }
  });

  return sung;
}

function lyricPlaces(
  lyrics: Lyric[],
  { measure, stave, renderedNotes }: RenderData,
): LyricPlace[] {
  const staveNotes = renderedNotes.map(({ note }) => note);

  return lyrics.map(({ tick, text }) => ({
    text,
    startTick: tick,
    endTick: tick + measure.endTick - measure.startTick,
    x: tickX(Math.max(tick, measure.startTick), stave, measure, staveNotes),
  }));
}

/**
 * Writes the Lyrics of a row on one line. As with Counts, their normal look is in
 * SVG attributes, so that it reaches the exported PDF.
 */
function drawLyrics(
  context: RenderContext,
  places: LyricPlace[],
  rowWidth: number,
  noteColor: string,
  y: number,
): TextBelow[] {
  context.save();
  context.setFillStyle(noteColor);
  context.setFont(BELOW_STAFF_FONT, `${BELOW_STAFF_FONT_SIZE}px`, 'normal');

  const { size, xs } = layOutLyrics(
    places.map(({ text, x }) => ({
      x,
      width: context.measureText(text).width,
    })),
    rowWidth,
    BELOW_STAFF_FONT_SIZE,
  );

  context.setFont(BELOW_STAFF_FONT, `${size}px`, 'normal');

  const drawn = places.map(({ text, startTick, endTick }, index) => {
    const group = context.openGroup('lyric') as SVGGElement;

    group.setAttribute('text-anchor', 'middle');
    context.fillText(text, xs[index], y);
    context.closeGroup();

    return { element: group, startTick, endTick };
  });

  context.restore();

  return drawn;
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
    belowStaff,
    stemDirection,
  }: SheetMusicOptions,
) {
  const stave = new Stave(xOffset, yOffset, width);
  const textYOffset = stemDirection === 1 ? -45 : 0;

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

  const counts =
    belowStaff === 'counts'
      ? drawCounts(
          context,
          stave,
          measure,
          staveNotes,
          colors.note,
          textBaseline(stave, stemDirection),
        )
      : [];
  const renderedNotes = staveNotes.map((staveNote, i) => ({
    tick: measure.notes[i].tick,
    note: staveNote,
    headDrums: staveNote.getKeys().map((key) => drumForKey(key)),
    accents: measure.notes[i].accents,
    ghosts: measure.notes[i].ghosts,
  }));

  return { stave, renderedNotes, counts };
}
