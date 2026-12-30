import { parseMidi } from 'midi-file';

/** One syllable of a Chart's Lyrics, or a whole word. See GLOSSARY.md. */
export interface Lyric {
  /** When it is sung, in Chart ticks. */
  tick: number;
  text: string;
}

const VOCALS_TRACK = 'PART VOCALS';

/**
 * The Lyrics a Chart file holds, in the order they are sung and ready to show.
 * A file they can't be read from has none.
 */
export function readLyrics(
  fileData: Buffer | Uint8Array,
  format: 'mid' | 'chart',
): Lyric[] {
  try {
    const written =
      format === 'mid' ? midiLyrics(fileData) : chartLyrics(fileData);

    return written
      .map(({ tick, text }) => ({ tick, text: cleanText(text) }))
      .filter(({ text }) => text !== '')
      .sort((a, b) => a.tick - b.tick);
  } catch {
    return [];
  }
}

/** Removes what tells a game how to sing or style the text. */
function cleanText(written: string): string {
  const text = written
    // Tags first, since a color tag has `=` and `#` in it.
    .replace(/<\/?[a-z#][^<>]*>/gi, '')
    .replace(/[#^*%$§]/g, '')
    .replace(/=/g, '-')
    .replace(/_/g, ' ')
    .trim();

  // A `+` slides the syllable before it, so there is nothing new to read.
  return /^\+-?$/.test(text) ? '' : text;
}

function chartLyrics(fileData: Buffer | Uint8Array): Lyric[] {
  const lyrics: Lyric[] = [];
  let section: string | undefined;

  decodeChart(fileData)
    .split('\n')
    .map((line) => line.trim())
    .forEach((line) => {
      section = /^\[(.+)\]/.exec(line)?.[1] ?? section;

      // The text ends at the last quote, as it can have quotes in it.
      const lyric = /^(\d+)\s*=\s*E\s+"lyric (.*)"$/.exec(line);

      if (section === 'Events' && lyric) {
        lyrics.push({ tick: Number(lyric[1]), text: lyric[2] });
      }
    });

  return lyrics;
}

/** Decodes a `.chart` file by its byte order mark, as `scan-chart` does. */
function decodeChart(fileData: Buffer | Uint8Array): string {
  const [first, second] = fileData;

  if (first === 0xff && second === 0xfe) {
    return new TextDecoder('utf-16le').decode(fileData);
  }

  if (first === 0xfe && second === 0xff) {
    return new TextDecoder('utf-16be').decode(fileData);
  }

  return new TextDecoder().decode(fileData);
}

function midiLyrics(fileData: Buffer | Uint8Array): Lyric[] {
  const vocals = parseMidi(fileData).tracks.find((track) =>
    track.some(
      (event) => event.type === 'trackName' && event.text === VOCALS_TRACK,
    ),
  );
  const lyrics: Lyric[] = [];
  let tick = 0;

  vocals?.forEach((event) => {
    tick += event.deltaTime;

    if (
      event.type === 'lyrics' ||
      (event.type === 'text' && !isAnimationCue(event.text))
    ) {
      lyrics.push({ tick, text: decodeMidiText(event.text) });
    }
  });

  return lyrics;
}

/** Whether a text event moves the singer on a game's stage, such as `[idle]`. */
function isAnimationCue(text: string): boolean {
  return /^\s*\[.*\]\s*$/.test(text);
}

/** `midi-file` gives one character per byte, which is right only for Latin-1. */
function decodeMidiText(text: string): string {
  const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0));

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return text;
  }
}
