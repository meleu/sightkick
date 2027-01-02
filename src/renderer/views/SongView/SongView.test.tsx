import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BEAT_SECONDS,
  COUNT_IN_BEATS,
  DRUM_CHART,
  FINGERPRINT,
  FIVE_MEASURE_CHART,
  GUITAR_ONLY_CHART,
  SINGLE_NOTE_CHART,
  TWO_DIFFICULTY_CHART,
  makeSong,
  plain,
  setupSongView,
  type SongViewHarness,
  type SongViewOptions,
} from '../test-support';
import type { EditedDrumPart, Song } from '../../../types';

const LYRICS_CHART = DRUM_CHART.replace(
  '[Events]\n{',
  '[Events]\n{\n  0 = E "lyric We"\n  192 = E "lyric are"',
);

/** What the Song view sends main to save the Edited Drum part. */
interface SavePayload {
  editedDrumPart: EditedDrumPart;
}

/** The Grid Steps of `drum`'s row in the open Measure. */
const steps = (drum: string) =>
  within(
    within(screen.getByTestId('measure-grid-panel'))
      .getAllByTestId('grid-row')
      .find((row) => row.getAttribute('data-drum') === drum)!,
  ).getAllByTestId('grid-step');
const drawing = () => document.querySelector('.vf-stavenote');
/**
 * Waits as the redraw after a changed setting does, for a frame and then a new
 * task. A redraw already waiting comes first, however slow the machine is.
 */
const redrawsSettled = () =>
  act(async () => {
    await new Promise((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve));
    });
  });
const MULTI_STEM = {
  audio: [
    { src: 'drums.ogg', name: 'drums' },
    { src: 'guitar.ogg', name: 'guitar' },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('opening a song', () => {
  it('shows the song header and real rendered sheet music', async () => {
    const view = setupSongView();

    await view.loadSong();

    expect(screen.getAllByText('Master of Puppets').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Metallica').length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(document.querySelectorAll('svg').length).toBeGreaterThan(0);
    });
  });

  it('prevents display sleep while open and releases it on leave', () => {
    const view = setupSongView();

    expect(view.sentChannels()).toContain('prevent-sleep');

    view.unmount();

    expect(view.sentChannels()).toContain('resume-sleep');
  });

  it('reports a load failure and returns to the library', async () => {
    const view = setupSongView();

    await act(async () => {
      view.ipc.emit('load-song', { error: 'missing' });
    });

    expect(screen.getByText("Couldn't open this song")).toBeInTheDocument();
    expect(screen.getByTestId('song-list-stub')).toBeInTheDocument();
  });

  it('reports a chart that has no parsable drum track', async () => {
    const view = setupSongView();

    await view.loadSong(makeSong(), GUITAR_ONLY_CHART);

    expect(screen.getByText('Chart parse failed')).toBeInTheDocument();
  });

  it('reports a chart file that cannot be read at all', async () => {
    const view = setupSongView();

    await view.loadSong(makeSong({ format: 'mid' }), 'not a midi file');

    expect(screen.getByText('Chart parse failed')).toBeInTheDocument();
    expect(screen.getAllByText('Master of Puppets').length).toBeGreaterThan(0);
  });

  it('shows the difficulty selected in app settings', async () => {
    const view = setupSongView({ settings: { difficulty: 'hard' } });

    await view.loadSong();

    expect(screen.getByText('hard')).toBeInTheDocument();
  });
});

describe('playing with count-in', () => {
  it('counts a full measure in, schedules the music at the count-in end, then plays', async () => {
    vi.useFakeTimers();

    try {
      const view = setupSongView();

      await view.loadSong();
      view.clickPlay();

      expect(screen.getByText('1')).toBeInTheDocument();

      const songStart = COUNT_IN_BEATS * BEAT_SECONDS;
      const scheduled = view.audio.bufferSources.flatMap((s) => s.starts);

      expect(scheduled.some((start) => start.at === songStart)).toBe(true);

      await view.completeCountIn();

      expect(screen.queryByText('1')).not.toBeInTheDocument();
      expect(view.startedSources().length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels the count-in when the play button is pressed again', async () => {
    vi.useFakeTimers();

    try {
      const view = setupSongView();

      await view.loadSong();
      view.clickPlay();

      expect(screen.getByText('1')).toBeInTheDocument();

      view.clickPlay();
      await view.completeCountIn();

      expect(screen.queryByText('1')).not.toBeInTheDocument();
      expect(view.startedSources()).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('disabling the count-in from settings', () => {
  it('starts playback immediately after the count-in switch is turned off', async () => {
    const view = setupSongView();

    await view.loadSong();

    view.openSettings();
    view.openMoreSettings();
    view.toggleSetting('count-in');
    view.clickPlay();

    expect(screen.queryByText('1')).not.toBeInTheDocument();
    expect(view.startedSources().length).toBeGreaterThan(0);
  });

  it('pauses and resumes from the play button', async () => {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong();

    view.clickPlay();
    expect(view.startedSources().length).toBeGreaterThan(0);

    view.clickPlay();
    expect(view.audio.state).toBe('suspended');
  });
});

describe('metronome', () => {
  it('unmuting the click track in settings makes the clicks audible on the beat grid', async () => {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong();

    view.openSettings();
    view.clickTrackMuteToggle();
    view.clickPlay();

    const clickGainRaised = view.audio.gainNodes.some((node) =>
      node.gain.calls.some((call) => call.value === 0.8),
    );

    expect(clickGainRaised).toBe(true);
  });
});

describe('playhead', () => {
  it('shows a cursor over the sheet by default', async () => {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong();

    expect(view.playheadCursor().style.display).not.toBe('none');

    view.clickPlay();

    expect(view.playheadCursor().style.display).not.toBe('none');
  });

  it('highlights the current measure instead when Measure style is chosen', async () => {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong();

    view.openSettings();
    view.clickTestId('playhead-Measure');
    view.clickPlay();

    const [firstMeasure] = view.measureHighlights();

    expect(firstMeasure).toHaveAttribute('data-current');
    expect(view.playheadCursor().style.display).toBe('none');
  });
});

describe('sheet appearance', () => {
  it('renders drum-colored noteheads until colors are switched off in settings', async () => {
    const view = setupSongView();

    await view.loadSong();

    expect(document.querySelectorAll('.vf-note-snare').length).toBeGreaterThan(
      0,
    );
    expect(document.querySelectorAll('.vf-note-uncolored')).toHaveLength(0);

    view.openSettings();
    view.openMoreSettings();
    view.toggleSetting('colors');

    await waitFor(() => {
      expect(
        document.querySelectorAll('.vf-note-uncolored').length,
      ).toBeGreaterThan(0);
      expect(document.querySelectorAll('.vf-note-snare')).toHaveLength(0);
    });
  });

  it('draws bar numbers only in a developer build', async () => {
    const sheetTexts = () =>
      [...document.querySelectorAll('svg text')].map(
        (text) => text.textContent,
      );
    const view = setupSongView({
      settings: { showBarNumbers: true, showTempo: false },
    });

    await view.loadSong();

    expect(document.querySelector('.vf-stavenote')).not.toBeNull();
    expect(sheetTexts()).toEqual([]);

    act(() => view.ipc.emit('check-dev', true));

    await waitFor(() => expect(sheetTexts()).toEqual(['1', '2']));
  });

  it('is not redrawn when a setting that does not affect it changes', async () => {
    const view = setupSongView();

    await view.loadSong();

    const original = drawing();

    expect(original).not.toBeNull();

    view.openSettings();
    view.openMoreSettings();
    view.toggleSetting('count-in');

    await waitFor(() =>
      expect(window.localStorage.getItem('settings.countIn')).toBe('false'),
    );
    await redrawsSettled();
    expect(drawing()).toBe(original);
  });

  it('is redrawn once, as last chosen, after several quick changes', async () => {
    const view = setupSongView();

    await view.loadSong();
    view.openSettings();
    view.openMoreSettings();

    const drawings = new Set([drawing()]);
    const watcher = new MutationObserver(() => drawings.add(drawing()));

    watcher.observe(document.body, { childList: true, subtree: true });
    view.toggleSetting('colors');
    view.toggleSetting('tempo');
    view.toggleSetting('colors');
    view.toggleSetting('colors');

    expect(screen.getByTestId('setting-colors')).not.toBeChecked();
    expect(screen.getByTestId('setting-tempo')).toBeChecked();
    expect(document.querySelectorAll('.vf-note-uncolored')).toHaveLength(0);

    await redrawsSettled();
    watcher.disconnect();

    expect(
      document.querySelectorAll('.vf-note-uncolored').length,
    ).toBeGreaterThan(0);
    expect(document.querySelectorAll('.vf-note-snare')).toHaveLength(0);
    expect(drawings.size).toBe(2);
  });
});

describe('Counts', () => {
  const counts = () =>
    [...document.querySelectorAll('.vf-count')].map((count) => count.outerHTML);

  it('shows and hides them from the settings, and remembers the choice', async () => {
    const view = setupSongView();

    await view.loadSong();

    expect(counts()).toHaveLength(0);

    view.openSettings();
    view.openMoreSettings();
    expect(screen.getByText('Below the staff')).toBeInTheDocument();
    view.clickTestId('below-staff-counts');

    await waitFor(() => expect(counts().length).toBeGreaterThan(0));
    expect(window.localStorage.getItem('settings.belowStaff')).toBe('"counts"');

    view.clickTestId('below-staff-nothing');

    await waitFor(() => expect(counts()).toHaveLength(0));
  });

  it('keeps them for a drummer who had them on before there were Lyrics', async () => {
    const view = setupSongView({ settings: { showCounts: true } });

    await view.loadSong();

    expect(counts().length).toBeGreaterThan(0);
  });

  it('keeps them for a drummer who chose them when they were elsewhere', async () => {
    const view = setupSongView({ settings: { aboveNotes: 'counts' } });

    await view.loadSong();

    expect(counts().length).toBeGreaterThan(0);
  });

  it.each([
    { showCounts: true, belowStaff: 'nothing' },
    { aboveNotes: 'counts', belowStaff: 'nothing' },
    { showCounts: true, aboveNotes: 'nothing' },
  ])('follows the latest choice of %o', async (settings) => {
    const view = setupSongView({ settings });

    await view.loadSong();

    expect(counts()).toHaveLength(0);
  });

  it('looks the same with drum colors on and off', async () => {
    const view = setupSongView({ settings: { belowStaff: 'counts' } });

    await view.loadSong();

    const inColor = counts();

    expect(inColor.length).toBeGreaterThan(0);

    view.openSettings();
    view.openMoreSettings();
    view.toggleSetting('colors');

    await waitFor(() =>
      expect(
        document.querySelectorAll('.vf-note-uncolored').length,
      ).toBeGreaterThan(0),
    );
    expect(counts()).toEqual(inColor);
  });
});

describe('Lyrics', () => {
  const lyrics = () =>
    [...document.querySelectorAll('.vf-lyric')].map(
      (lyric) => lyric.textContent,
    );
  const noLyrics = () => screen.queryByText('This song has no lyrics');

  it.each(['/song-1?gameMode=perform', '/song-1?gameMode=practice'])(
    'takes the place of Counts at %s',
    async (route) => {
      const view = setupSongView({ route, settings: { belowStaff: 'counts' } });

      await view.loadSong(makeSong(), LYRICS_CHART);

      expect(lyrics()).toEqual([]);

      view.openSettings();
      view.openMoreSettings();
      view.clickTestId('below-staff-lyrics');

      await waitFor(() => expect(lyrics()).toEqual(['We', 'are']));
      expect(document.querySelector('.vf-count')).toBeNull();
      expect(noLyrics()).toBeNull();
    },
  );

  it('says when the Song has none, and remembers the choice', async () => {
    const view = setupSongView({ settings: { belowStaff: 'lyrics' } });

    await view.loadSong(makeSong(), DRUM_CHART);

    view.openSettings();
    view.openMoreSettings();

    expect(noLyrics()).not.toBeNull();
    expect(window.localStorage.getItem('settings.belowStaff')).toBe('"lyrics"');

    view.clickTestId('below-staff-nothing');

    await waitFor(() => expect(noLyrics()).toBeNull());
  });
});

describe('drumming and scoring', () => {
  it('reports the run after a hit lands on a charted note', async () => {
    const view = setupSongView({
      settings: { countIn: false },
      keyboard: { kit: { snare: ['keyboard:KeyJ'] } },
    });

    await view.loadSong();

    view.clickPlay();
    await view.pressKey('KeyJ');
    await view.finishSong();

    expect(screen.getByTestId('score-modal')).toBeInTheDocument();
    expect(view.recordScorePayloads()).toEqual([
      {
        id: 'song-1',
        difficulty: 'expert',
        score: { hitNotes: 1, totalNotes: 8, falseHits: 0 },
        drumPart: { kind: 'original' },
      },
    ]);
  });

  it('counts a hit on the wrong drum against the score', async () => {
    const view = setupSongView({
      settings: { countIn: false },
      keyboard: {
        kit: { snare: ['keyboard:KeyJ'], kick: ['keyboard:KeyK'] },
      },
    });

    await view.loadSong();

    view.clickPlay();
    await view.pressKey('KeyJ');
    await view.pressKey('KeyK');
    await view.finishSong();

    expect(view.recordScorePayloads()).toEqual([
      {
        id: 'song-1',
        difficulty: 'expert',
        score: { hitNotes: 1, totalNotes: 8, falseHits: 1 },
        drumPart: { kind: 'original' },
      },
    ]);
  });

  it('reports a run with no hits too, leaving the Catalog to judge it', async () => {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong();

    view.clickPlay();
    await view.finishSong();

    expect(screen.getByTestId('score-modal')).toBeInTheDocument();
    expect(view.recordScorePayloads()).toEqual([
      {
        id: 'song-1',
        difficulty: 'expert',
        score: { hitNotes: 0, totalNotes: 8, falseHits: 0 },
        drumPart: { kind: 'original' },
      },
    ]);
  });

  it('reports a run that is worse than the score it loaded', async () => {
    const view = setupSongView({
      settings: { countIn: false },
      keyboard: { kit: { snare: ['keyboard:KeyJ'] } },
    });

    await view.loadSong(
      makeSong({
        scoreData: { expert: { hitNotes: 8, totalNotes: 8, falseHits: 0 } },
      }),
    );

    view.clickPlay();
    await view.pressKey('KeyJ');
    await view.finishSong();

    expect(screen.getByTestId('score-modal')).toBeInTheDocument();
    expect(view.recordScorePayloads()).toEqual([
      {
        id: 'song-1',
        difficulty: 'expert',
        score: { hitNotes: 1, totalNotes: 8, falseHits: 0 },
        drumPart: { kind: 'original' },
      },
    ]);
  });

  it('treats a kit key that doubles as the pause control as a drum while playing', async () => {
    const view = setupSongView({
      settings: { countIn: false },
      keyboard: {
        kit: { snare: ['keyboard:KeyJ'] },
        controls: { pause: ['keyboard:KeyJ'] },
      },
    });

    await view.loadSong();

    view.clickPlay();
    await view.pressKey('KeyJ');

    expect(view.audio.state).toBe('running');

    await view.finishSong();

    expect(view.recordScorePayloads()).toEqual([
      {
        id: 'song-1',
        difficulty: 'expert',
        score: { hitNotes: 1, totalNotes: 8, falseHits: 0 },
        drumPart: { kind: 'original' },
      },
    ]);
  });

  it('restarts the song from the top on retry and stops the background audio', async () => {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong();

    view.clickPlay();
    await view.finishSong();

    const [firstRunSource] = view.startedSources();

    expect(firstRunSource).toBeDefined();

    view.clickTestId('score-retry');

    expect(firstRunSource.stopped).toBe(true);
    expect(view.startedSources().length).toBeGreaterThan(0);
  });

  it('stops the background audio and returns to the library on next song', async () => {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong();

    view.clickPlay();
    await view.finishSong();

    expect(view.startedSources().length).toBeGreaterThan(0);

    view.clickTestId('score-next');

    expect(view.startedSources()).toHaveLength(0);
    expect(screen.getByTestId('song-list-stub')).toBeInTheDocument();
  });

  it('advances from the score modal to the library with the confirm control', async () => {
    const view = setupSongView({
      settings: { countIn: false },
      keyboard: { controls: { confirm: ['keyboard:Enter'] } },
    });

    await view.loadSong();

    view.clickPlay();
    await view.finishSong();
    await view.pressKey('Enter');

    expect(screen.getByTestId('song-list-stub')).toBeInTheDocument();
  });

  it('waits for the hit tolerance window after the last measure before showing the score modal', async () => {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong(makeSong(), SINGLE_NOTE_CHART);

    view.clickPlay();
    await view.advancePlayback(2);

    expect(screen.queryByTestId('score-modal')).not.toBeInTheDocument();

    await view.advancePlayback(0.1);

    expect(screen.getByTestId('score-modal')).toBeInTheDocument();
  });

  it('continues updating the playback time in the background while the score modal is open', async () => {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong(makeSong(), SINGLE_NOTE_CHART);

    view.clickPlay();
    await view.advancePlayback(2.1);

    expect(screen.getByTestId('score-modal')).toBeInTheDocument();
    await waitFor(() => {
      expect(view.currentTimeText()).toBe('00:02');
    });

    await view.advancePlayback(1);

    await waitFor(() => {
      expect(view.currentTimeText()).toBe('00:03');
    });
  });
});

describe('transport controls', () => {
  it('starts and pauses playback from mapped keys', async () => {
    const view = setupSongView({
      settings: { countIn: false },
      keyboard: {
        controls: { confirm: ['keyboard:Enter'], pause: ['keyboard:Space'] },
      },
    });

    await view.loadSong();

    await view.pressKey('Enter');
    expect(view.startedSources().length).toBeGreaterThan(0);

    await view.pressKey('Space');
    expect(view.audio.state).toBe('suspended');
  });

  it('returns to the library from the back control while stopped', async () => {
    const view = setupSongView({
      keyboard: { controls: { back: ['keyboard:Escape'] } },
    });

    await view.loadSong();
    await view.pressKey('Escape');

    expect(screen.getByTestId('song-list-stub')).toBeInTheDocument();
  });

  it('navigates back to the library from the back button', async () => {
    const view = setupSongView();

    await view.loadSong();
    view.clickTestId('back-button');

    expect(screen.getByTestId('song-list-stub')).toBeInTheDocument();
  });
});

describe('exporting a PDF', () => {
  it('sends the rendered sheet to main and reports success', async () => {
    const view = setupSongView();

    await view.loadSong();

    view.openSettings();
    view.clickTestId('export-pdf');

    const request = view.ipc.sent.find((s) => s.channel === 'export-pdf');

    expect(request?.args[0]).toMatchObject({
      fileName: 'Master of Puppets - Metallica.pdf',
    });

    await act(async () => {
      view.ipc.emit('export-pdf', { ok: true, filePath: '/tmp/out.pdf' });
    });

    expect(screen.getByText('PDF exported')).toBeInTheDocument();
  });
});

describe('exporting a PDF with something below the staff', () => {
  const TEXTS = [
    ['counts', '.vf-count'],
    ['lyrics', '.vf-lyric'],
  ];

  async function exportWith(belowStaff: string) {
    const view = setupSongView({ settings: { belowStaff } });

    await view.loadSong(makeSong(), LYRICS_CHART);
    view.openSettings();
    view.clickTestId('export-pdf');

    const request = view.ipc.sent.find((s) => s.channel === 'export-pdf');
    const { html } = request?.args[0] as { html: string };

    return new DOMParser().parseFromString(html, 'text/html');
  }

  it.each(TEXTS)(
    'includes the %s as they are drawn',
    async (what, selector) => {
      const exported = await exportWith(what);
      const markup = (root: ParentNode) =>
        [...root.querySelectorAll(selector)].map(
          (element) => element.outerHTML,
        );

      expect(markup(document).length).toBeGreaterThan(0);
      expect(markup(exported)).toEqual(markup(document));
    },
  );

  it.each(TEXTS)(
    'has the %s below the staff without cutting them off',
    async (what, selector) => {
      const exported = await exportWith(what);
      const texts = [...exported.querySelectorAll(`${selector} text`)];

      expect(texts.length).toBeGreaterThan(0);
      texts.forEach((text) => {
        const y = Number(text.getAttribute('y'));
        const [, top, , height] = text
          .closest('svg')!
          .getAttribute('viewBox')!
          .split(' ')
          .map(Number);

        // The bottom line of the staff is 80 px down the row.
        expect(y).toBeGreaterThan(80);
        expect(y + 3).toBeLessThan(top + height);
      });
    },
  );

  it.each(TEXTS)(
    'exports the %s in their normal look mid-song',
    async (belowStaff, selector) => {
      const view = setupSongView({ settings: { belowStaff, countIn: false } });
      // All that can change how one looks in the PDF, other than its classes.
      const looks = (root: ParentNode) =>
        [...root.querySelectorAll(selector)].map((element) => {
          const copy = element.cloneNode(true) as Element;

          copy.removeAttribute('class');

          return copy.outerHTML;
        });

      await view.loadSong(makeSong(), LYRICS_CHART);

      const normal = looks(document);

      view.clickPlay();
      await view.advancePlayback(0.6);
      expect(document.querySelectorAll('.vf-below-past')).toHaveLength(1);
      expect(document.querySelectorAll('.vf-below-active')).toHaveLength(1);

      view.openSettings();
      view.clickTestId('export-pdf');

      const request = view.ipc.sent.find((s) => s.channel === 'export-pdf');
      const { html } = request?.args[0] as { html: string };
      const exported = new DOMParser().parseFromString(html, 'text/html');

      expect(normal.length).toBeGreaterThan(1);
      expect(looks(exported)).toEqual(normal);
      expect(exported.querySelector('style')?.textContent).not.toContain(
        'vf-below',
      );
    },
  );
});

describe('practice mode', () => {
  it('offers speed and loop controls instead of scoring', async () => {
    const view = setupSongView({ route: '/song-1?gameMode=practice' });

    await view.loadSong();

    expect(screen.getByText('Speed:')).toBeInTheDocument();
    expect(screen.getByText('Loop:')).toBeInTheDocument();
  });

  it('shows no speed or loop controls when performing', async () => {
    const view = setupSongView();

    await view.loadSong();

    expect(screen.queryByText('Speed:')).toBeNull();
    expect(screen.queryByText('Loop:')).toBeNull();
  });

  it('moves the measure focus with the mapped navigation keys', async () => {
    const view = setupSongView({
      route: '/song-1?gameMode=practice',
      keyboard: {
        controls: { right: ['keyboard:ArrowRight'] },
      },
    });

    await view.loadSong();

    expect(
      view.measureHighlights().some((el) => el.hasAttribute('data-focused')),
    ).toBe(false);

    await view.pressKey('ArrowRight');

    expect(
      view.measureHighlights().some((el) => el.hasAttribute('data-focused')),
    ).toBe(true);
  });

  it('advances the measure focus with repeated navigation', async () => {
    const view = setupSongView({
      route: '/song-1?gameMode=practice',
      keyboard: { controls: { right: ['keyboard:ArrowRight'] } },
    });

    await view.loadSong();

    await view.pressKey('ArrowRight');
    await view.pressKey('ArrowRight');

    const focused = view
      .measureHighlights()
      .find((el) => el.hasAttribute('data-focused'));

    expect(focused).toHaveAttribute('data-measure-index', '1');
  });

  it('locks a loop from the focused measure, extends it, and clears it', async () => {
    const view = setupSongView({
      route: '/song-1?gameMode=practice',
      keyboard: {
        controls: {
          right: ['keyboard:ArrowRight'],
          confirm: ['keyboard:Enter'],
          back: ['keyboard:Escape'],
        },
      },
    });

    await view.loadSong();

    await view.pressKey('ArrowRight');
    await view.pressKey('Enter');

    expect(screen.getByText('Looping Section')).toBeInTheDocument();
    expect(screen.getByText('Measure 1')).toBeInTheDocument();

    await view.pressKey('ArrowRight');

    expect(screen.getByText('Measure 1 - 2')).toBeInTheDocument();

    await view.pressKey('Escape');

    expect(screen.queryByText('Looping Section')).not.toBeInTheDocument();
  });

  it('adjusts and clamps the practice speed', async () => {
    const view = setupSongView({
      route: '/song-1?gameMode=practice',
      keyboard: {
        controls: {
          faster: ['keyboard:Equal'],
          slower: ['keyboard:Minus'],
        },
      },
    });

    await view.loadSong();

    const speed = () =>
      (screen.getByRole('spinbutton') as HTMLInputElement).value;

    expect(speed()).toBe('1.0');

    await view.pressKey('Equal');
    expect(speed()).toBe('1.1');

    for (let i = 0; i < 20; i += 1) {
      await view.pressKey('Equal');
    }

    expect(speed()).toBe('2.0');

    for (let i = 0; i < 30; i += 1) {
      await view.pressKey('Minus');
    }

    expect(speed()).toBe('0.3');
  });

  it('starts playback on confirm when no measure is selected', async () => {
    const view = setupSongView({
      route: '/song-1?gameMode=practice',
      settings: { countIn: false },
      keyboard: { controls: { confirm: ['keyboard:Enter'] } },
    });

    await view.loadSong();

    await view.pressKey('Enter');

    expect(view.startedSources().length).toBeGreaterThan(0);
  });
});

describe('copying a measure', () => {
  it('copies the notes of the difficulty on screen', async () => {
    const writeText = vi.fn();

    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

    const view = setupSongView({
      route: '/song-1?gameMode=practice',
      settings: { difficulty: 'hard' },
    });

    await view.loadSong(makeSong(), TWO_DIFFICULTY_CHART);
    view.clickTestId('loop-toggle');
    fireEvent.click(view.measureHighlights()[0], { ctrlKey: true });

    expect(writeText).toHaveBeenCalledWith('res=192 ts=4/4\n192 kick');
  });
});

describe('practice loop selection', () => {
  it('selects a loop range by dragging across measures', async () => {
    const view = setupSongView({ route: '/song-1?gameMode=practice' });

    await view.loadSong();

    const [a, b] = view.measureHighlights();

    fireEvent.mouseDown(a);
    fireEvent.mouseEnter(b);

    expect(screen.getByText('Measure 1 - 2')).toBeInTheDocument();
    expect(a).toHaveAttribute('data-selected', 'true');
    expect(b).toHaveAttribute('data-selected', 'true');
  });

  it('normalizes a backward drag', async () => {
    const view = setupSongView({ route: '/song-1?gameMode=practice' });

    await view.loadSong();

    const [a, b] = view.measureHighlights();

    fireEvent.mouseDown(b);
    fireEvent.mouseEnter(a);

    expect(screen.getByText('Measure 1 - 2')).toBeInTheDocument();
  });

  it('stops extending the range once the drag ends', async () => {
    const view = setupSongView({ route: '/song-1?gameMode=practice' });

    await view.loadSong();

    const [a, b] = view.measureHighlights();

    fireEvent.mouseDown(a);
    fireEvent.mouseUp(document.body);
    fireEvent.mouseEnter(b);

    expect(screen.getByText('Measure 1')).toBeInTheDocument();
  });

  it('does not select while looping is off', async () => {
    const view = setupSongView({ route: '/song-1?gameMode=practice' });

    await view.loadSong();
    view.clickTestId('loop-toggle');

    fireEvent.mouseDown(view.measureHighlights()[0]);

    expect(screen.queryByText('Looping Section')).not.toBeInTheDocument();
  });

  it('clears the selected range from the loop control', async () => {
    const view = setupSongView({ route: '/song-1?gameMode=practice' });

    await view.loadSong();

    fireEvent.mouseDown(view.measureHighlights()[0]);
    expect(screen.getByText('Looping Section')).toBeInTheDocument();

    view.clickTestId('clear-loop');

    expect(screen.queryByText('Looping Section')).not.toBeInTheDocument();
  });

  it('plays from a clicked measure once looping is off', async () => {
    const view = setupSongView({
      route: '/song-1?gameMode=practice',
      settings: { countIn: false },
    });

    await view.loadSong();
    view.clickTestId('loop-toggle');

    fireEvent.click(view.measureHighlights()[1]);

    await waitFor(() => {
      expect(view.startedSources().length).toBeGreaterThan(0);
    });
  });

  it('keeps playing past the last measure when looping is off', async () => {
    const view = setupSongView({
      route: '/song-1?gameMode=practice',
      settings: { countIn: false },
    });

    await view.loadSong(makeSong(), SINGLE_NOTE_CHART);
    view.clickTestId('loop-toggle');
    view.clickPlay();

    await waitFor(() => {
      expect(view.startedSources().length).toBeGreaterThan(0);
    });

    await view.advancePlayback(3.5);

    await waitFor(() => {
      expect(view.currentTimeText()).toBe('00:03');
    });
    expect(view.startedSources().length).toBeGreaterThan(0);
  });
});

describe('choosing a Loop by touch', () => {
  /** Presses a Measure with a finger or a mouse, as browsers report it. */
  const press = (measure: HTMLElement, pointerType: 'touch' | 'mouse') => {
    fireEvent.pointerDown(measure, { pointerType });

    // A finger's mouse events only follow once it is lifted.
    if (pointerType === 'touch') {
      fireEvent.pointerUp(measure, { pointerType });
      fireEvent.mouseEnter(measure);
      fireEvent.mouseDown(measure);
    } else {
      fireEvent.mouseDown(measure);
      fireEvent.pointerUp(measure, { pointerType });
    }

    fireEvent.mouseUp(measure);
    fireEvent.click(measure);
  };
  const tap = (measure: HTMLElement) => press(measure, 'touch');
  const openFiveMeasures = async () => {
    const view = setupSongView({ route: '/song-1?gameMode=practice' });

    await view.loadSong(makeSong(), FIVE_MEASURE_CHART);
    expect(view.measureHighlights()).toHaveLength(5);

    return view;
  };

  it('starts a one-Measure Loop with the first tap', async () => {
    const view = await openFiveMeasures();

    tap(view.measureHighlights()[2]);

    expect(screen.getByText('Measure 3')).toBeInTheDocument();
  });

  it.each([
    { direction: 'forwards', second: 4, loop: 'Measure 3 - 5' },
    { direction: 'backwards', second: 0, loop: 'Measure 1 - 3' },
  ])(
    'extends the Loop $direction with the second tap',
    async ({ second, loop }) => {
      const view = await openFiveMeasures();

      tap(view.measureHighlights()[2]);
      tap(view.measureHighlights()[second]);

      expect(screen.getByText(loop)).toBeInTheDocument();
    },
  );

  it('starts over with the third tap', async () => {
    const view = await openFiveMeasures();

    tap(view.measureHighlights()[1]);
    tap(view.measureHighlights()[2]);
    tap(view.measureHighlights()[4]);

    expect(screen.getByText('Measure 5')).toBeInTheDocument();

    tap(view.measureHighlights()[3]);

    expect(screen.getByText('Measure 4 - 5')).toBeInTheDocument();
  });

  it('starts a new Loop with the first tap after clearing it', async () => {
    const view = await openFiveMeasures();

    tap(view.measureHighlights()[0]);
    view.clickTestId('clear-loop');
    tap(view.measureHighlights()[2]);

    expect(screen.getByText('Measure 3')).toBeInTheDocument();
  });

  it('keeps the Loop when a finger is dragged', async () => {
    const view = await openFiveMeasures();
    const [first, second, third] = view.measureHighlights();

    tap(first);
    fireEvent.pointerDown(second, { pointerType: 'touch' });
    fireEvent.pointerMove(second, { pointerType: 'touch' });
    fireEvent.pointerCancel(second, { pointerType: 'touch' });

    expect(screen.getByText('Measure 1')).toBeInTheDocument();

    tap(third);

    expect(screen.getByText('Measure 1 - 3')).toBeInTheDocument();
  });

  it('follows the input used at the moment', async () => {
    const view = await openFiveMeasures();
    const measures = view.measureHighlights();

    tap(measures[0]);
    press(measures[2], 'mouse');

    expect(screen.getByText('Measure 3')).toBeInTheDocument();

    press(measures[3], 'mouse');

    expect(screen.getByText('Measure 4')).toBeInTheDocument();

    tap(measures[1]);

    expect(screen.getByText('Measure 2')).toBeInTheDocument();

    tap(measures[4]);

    expect(screen.getByText('Measure 2 - 5')).toBeInTheDocument();
  });

  it('chooses no Loop while looping is off', async () => {
    const view = await openFiveMeasures();

    view.clickTestId('loop-toggle');
    tap(view.measureHighlights()[0]);
    view.clickTestId('loop-toggle');

    expect(screen.queryByText('Looping Section')).not.toBeInTheDocument();
  });
});

describe('the stem mixer', () => {
  it('shows a volume control for each stem in the mix', async () => {
    const view = setupSongView();

    await view.loadSong(makeSong(MULTI_STEM));
    view.openSettings();

    await waitFor(() => {
      expect(screen.getByText('drums')).toBeInTheDocument();
    });
    expect(screen.getByText('guitar')).toBeInTheDocument();
  });

  it('soloing a stem silences the others at the audio boundary', async () => {
    const view = setupSongView();

    await view.loadSong(makeSong(MULTI_STEM));
    view.openSettings();

    await waitFor(() => {
      expect(screen.getByText('drums')).toBeInTheDocument();
    });

    const silentBefore = view.mutedGainCount();

    fireEvent.click(view.mixerControls('drums').solo);

    expect(view.mutedGainCount()).toBeGreaterThan(silentBefore);
    expect(view.mixerControls('guitar').mute).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('muting then unmuting a stem restores its previous level', async () => {
    const view = setupSongView();

    await view.loadSong(makeSong(MULTI_STEM));
    view.openSettings();

    await waitFor(() => {
      expect(screen.getByText('drums')).toBeInTheDocument();
    });

    const silentBefore = view.mutedGainCount();

    fireEvent.click(view.mixerControls('drums').mute);
    expect(view.mixerControls('drums').mute).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(view.mutedGainCount()).toBeGreaterThan(silentBefore);

    fireEvent.click(view.mixerControls('drums').mute);
    expect(view.mixerControls('drums').mute).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(view.mutedGainCount()).toBe(silentBefore);
  });

  it('mutes and unmutes the master output', async () => {
    const view = setupSongView();

    await view.loadSong(makeSong(MULTI_STEM));
    view.openSettings();

    await waitFor(() => {
      expect(screen.getByText('Master')).toBeInTheDocument();
    });

    const silentBefore = view.mutedGainCount();

    fireEvent.click(view.masterMuteButton());
    expect(view.masterMuteButton()).toHaveAttribute('aria-pressed', 'true');
    expect(view.mutedGainCount()).toBeGreaterThan(silentBefore);

    fireEvent.click(view.masterMuteButton());
    expect(view.masterMuteButton()).toHaveAttribute('aria-pressed', 'false');
    expect(view.mutedGainCount()).toBe(silentBefore);
  });
});

describe('the score summary', () => {
  it('reports the accuracy and note counts of a run', async () => {
    const view = setupSongView({
      settings: { countIn: false },
      keyboard: { kit: { snare: ['keyboard:KeyJ'] } },
    });

    await view.loadSong();

    view.clickPlay();
    await view.pressKey('KeyJ');
    await view.finishSong();

    const modal = screen.getByTestId('score-modal');

    expect(within(modal).getByText('13% accuracy')).toBeInTheDocument();
    expect(within(modal).getByText('8 notes hit')).toBeInTheDocument();
    expect(within(modal).getByText('0 false hits')).toBeInTheDocument();
  });

  it('celebrates a flawless run with Perfect and five stars', async () => {
    const view = setupSongView({
      settings: { countIn: false },
      keyboard: { kit: { snare: ['keyboard:KeyJ'] } },
    });

    await view.loadSong(makeSong(), SINGLE_NOTE_CHART);

    view.clickPlay();
    await view.pressKey('KeyJ');
    await view.finishSong();

    const modal = screen.getByTestId('score-modal');

    expect(within(modal).getByText('Perfect')).toBeInTheDocument();
    expect(modal.querySelectorAll('[data-filled]')).toHaveLength(5);
  });
});

describe('the playback time display', () => {
  it('reflects a seek in the elapsed-time readout', async () => {
    const view = setupSongView({ route: '/song-1?gameMode=practice' });

    await view.loadSong();

    expect(view.currentTimeText()).toBe('00:00');

    view.seekToEnd();

    await waitFor(() => {
      expect(view.currentTimeText()).toBe('00:04');
    });
  });
});

describe('the reference legend', () => {
  it('shows the drum reference and hides it when switched off', async () => {
    const view = setupSongView();

    await view.loadSong();

    expect(screen.getByText('Snare')).toBeInTheDocument();
    expect(screen.getByText('Kick')).toBeInTheDocument();

    view.openSettings();
    view.openMoreSettings();
    view.toggleSetting('reference');

    await waitFor(() => {
      expect(screen.queryByText('Snare')).not.toBeInTheDocument();
    });
  });
});

describe('editing a Measure', () => {
  const PRACTICE = '/song-1?gameMode=practice';

  async function openForEditing(
    index: number,
    {
      chartText = DRUM_CHART,
      song,
      keyboard,
    }: {
      chartText?: string;
      song?: Partial<Song>;
      keyboard?: SongViewOptions['keyboard'];
    } = {},
  ) {
    const view = setupSongView({
      route: PRACTICE,
      settings: { countIn: false },
      keyboard,
    });

    await view.loadSong(makeSong(song), chartText);
    view.clickTestId('edit-toggle');
    fireEvent.click(view.measureHighlights()[index]);

    return view;
  }

  function panel() {
    return screen.getByTestId('measure-grid-panel');
  }

  /** Opens the Convert menu and returns its item with this name. */
  const convertItem = (name: string) => {
    fireEvent.click(screen.getByTestId('grid-convert'));

    return within(screen.getByRole('menu', { name: 'Convert' })).getByRole(
      'menuitem',
      { name },
    );
  };
  /** Presses the OK button of the dialog that opened last. */
  const confirmConversion = async (title: string) => {
    // A cancelled dialog may still be closing, so confirm in the newest.
    const dialogs = await screen.findAllByRole('dialog', { name: title });

    fireEvent.click(
      within(dialogs.at(-1)!).getByRole('button', { name: 'Convert' }),
    );
  };
  const stepsWithNotes = (drum: string) =>
    steps(drum).flatMap((step, i) =>
      step.hasAttribute('data-note') ? [i] : [],
    );
  const drawnNotes = (drum: string) =>
    document.querySelectorAll(`.vf-note-${drum}`).length;

  it('draws an edit at once, with a setting whose redraw was waiting', async () => {
    const view = await openForEditing(0);

    view.openSettings();
    view.openMoreSettings();

    const snares = drawnNotes('snare');
    const original = drawing();

    view.toggleSetting('colors');

    expect(snares).toBeGreaterThan(0);
    expect(drawing()).toBe(original);

    const notes = document.querySelectorAll('.vf-notehead').length;

    fireEvent.click(steps('kick')[2]);

    const edited = drawing();

    expect(document.querySelectorAll('.vf-notehead')).toHaveLength(notes + 1);
    expect(drawnNotes('snare')).toBe(0);

    await redrawsSettled();

    expect(drawing()).toBe(edited);
  });

  it('offers an Edit toggle in Practice mode, off when the Song opens', async () => {
    const view = setupSongView({ route: PRACTICE });

    await view.loadSong();

    expect(screen.getByTestId('edit-toggle')).not.toBeChecked();
  });

  it('offers no Edit toggle in Perform mode', async () => {
    const view = setupSongView();

    await view.loadSong();

    expect(screen.queryByTestId('edit-toggle')).toBeNull();
  });

  it('opens a clicked Measure and loops it without playing', async () => {
    const view = await openForEditing(1);

    expect(within(panel()).getByText('Measure 2')).toBeInTheDocument();
    expect(screen.getByText('Looping Section')).toBeInTheDocument();
    expect(view.measureHighlights()[1]).toHaveAttribute(
      'data-selected',
      'true',
    );
    expect(view.startedSources()).toHaveLength(0);
  });

  it('loops the opened Measure even when looping was off', async () => {
    const view = setupSongView({ route: PRACTICE });

    await view.loadSong();
    view.clickTestId('loop-toggle');
    view.clickTestId('edit-toggle');
    fireEvent.click(view.measureHighlights()[0]);

    expect(screen.getByText('Looping Section')).toBeInTheDocument();
  });

  it('shows one row per Drum in the Kit, as on the staff, and one column per Step', async () => {
    await openForEditing(0);

    const rows = within(panel()).getAllByTestId('grid-row');

    // The Song has pro drums, so its Kit has every Drum, top to bottom as on
    // the staff.
    expect(rows.map((row) => row.getAttribute('data-drum'))).toEqual([
      'crash',
      'hihat',
      'ride',
      'tom1',
      'tom2',
      'snare',
      'tom3',
      'kick',
    ]);
    rows.forEach((row) => {
      expect(within(row).getAllByTestId('grid-step')).toHaveLength(16);
    });

    // The Song has a snare on every Beat.
    const snareSteps = within(
      rows.find((row) => row.getAttribute('data-drum') === 'snare')!,
    ).getAllByTestId('grid-step');

    expect(
      snareSteps.flatMap((step, i) =>
        step.hasAttribute('data-note') ? [i] : [],
      ),
    ).toEqual([0, 4, 8, 12]);
  });

  it('moves to the neighbouring Measures, and the loop with it', async () => {
    await openForEditing(0);

    fireEvent.click(screen.getByTestId('grid-next-measure'));

    expect(within(panel()).getByText('Measure 2')).toBeInTheDocument();
    expect(screen.getByTestId('grid-next-measure')).toBeDisabled();

    fireEvent.click(screen.getByTestId('grid-previous-measure'));

    expect(within(panel()).getByText('Measure 1')).toBeInTheDocument();
    expect(screen.getByTestId('grid-previous-measure')).toBeDisabled();
    expect(
      screen.getByText('Looping Section').nextElementSibling,
    ).toHaveTextContent('Measure 1');
  });

  describe('keeping the open Measure in view', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    // jsdom has no layout, so the sheet is laid out by hand: a 400px tall
    // scrolling sheet where only the Measures named as visible fit.
    async function openWithLayout(index: number, visible: number[]) {
      const view = setupSongView({
        route: PRACTICE,
        settings: { countIn: false },
      });

      await view.loadSong(makeSong(), DRUM_CHART);
      view.clickTestId('edit-toggle');

      const highlights = view.measureHighlights();
      const sheet = highlights[0].closest<HTMLElement>('.overflow-auto')!;

      sheet.style.overflowY = 'auto';
      Object.defineProperty(sheet, 'clientHeight', { value: 400 });
      Object.defineProperty(sheet, 'scrollHeight', { value: 1000 });
      vi.spyOn(sheet, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 0, 800, 400),
      );
      highlights.forEach((highlight, i) => {
        vi.spyOn(highlight, 'getBoundingClientRect').mockReturnValue(
          new DOMRect(0, visible.includes(i) ? 100 : 500, 800, 150),
        );
      });

      const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');

      fireEvent.click(highlights[index]);

      return { highlights, scrolled };
    }

    it('scrolls the sheet to the opened Measure when it is out of view', async () => {
      const { highlights, scrolled } = await openWithLayout(1, [0]);

      expect(scrolled.mock.contexts).toContain(highlights[1]);
    });

    it('leaves the sheet where it is when the Measure is in view', async () => {
      const { scrolled } = await openWithLayout(0, [0]);

      expect(scrolled).not.toHaveBeenCalled();
    });

    it('leaves the sheet where it is when the open Measure is edited', async () => {
      // The playback cursor stays on the first Measure, in view, so only the
      // open second Measure could pull the sheet.
      const { highlights, scrolled } = await openWithLayout(1, [0, 1]);

      // The drummer scrolls the open Measure out of view, then edits it.
      vi.spyOn(highlights[1], 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 500, 800, 150),
      );
      fireEvent.click(within(panel()).getAllByTestId('grid-step')[0]);

      expect(scrolled.mock.contexts).not.toContain(highlights[1]);
    });

    it('leaves the sheet on the open Measure when an edit redraws it', async () => {
      // The playback cursor stays on the first Measure, scrolled out of view.
      const { highlights, scrolled } = await openWithLayout(1, [1]);

      scrolled.mockClear();
      fireEvent.click(within(panel()).getAllByTestId('grid-step')[0]);

      expect(scrolled.mock.contexts).not.toContain(highlights[0]);
    });

    it('scrolls to the next Measure when it is out of view', async () => {
      const { highlights, scrolled } = await openWithLayout(0, [0]);

      fireEvent.click(screen.getByTestId('grid-next-measure'));

      expect(scrolled.mock.contexts).toContain(highlights[1]);
    });
  });

  it('leaves the loop on the last open Measure when the panel closes', async () => {
    const view = await openForEditing(0);

    fireEvent.click(screen.getByTestId('grid-next-measure'));
    fireEvent.click(screen.getByTestId('grid-close'));

    expect(screen.queryByTestId('measure-grid-panel')).toBeNull();
    expect(view.measureHighlights()[1]).toHaveAttribute(
      'data-selected',
      'true',
    );
  });

  it('closes the panel when editing is turned off', async () => {
    const view = await openForEditing(0);

    view.clickTestId('edit-toggle');

    expect(screen.queryByTestId('measure-grid-panel')).toBeNull();
  });

  it('opens the first Measure of the Loop when editing is turned on', async () => {
    const view = setupSongView({
      route: PRACTICE,
      settings: { countIn: false },
    });

    await view.loadSong();

    const [a, b] = view.measureHighlights();

    fireEvent.mouseDown(a);
    fireEvent.mouseEnter(b);
    fireEvent.mouseUp(document.body);
    view.clickTestId('edit-toggle');

    expect(within(panel()).getByText('Measure 1')).toBeInTheDocument();
    expect(
      screen.getByText('Looping Section').nextElementSibling,
    ).toHaveTextContent('Measure 1');
    expect(b).not.toHaveAttribute('data-selected', 'true');
  });

  it('reopens the last open Measure when editing is turned off and on', async () => {
    const view = await openForEditing(0);

    fireEvent.click(screen.getByTestId('grid-next-measure'));
    view.clickTestId('edit-toggle');
    view.clickTestId('edit-toggle');

    expect(within(panel()).getByText('Measure 2')).toBeInTheDocument();
  });

  it('opens no Measure when editing is turned on with looping off', async () => {
    const view = setupSongView({ route: PRACTICE });

    await view.loadSong();
    fireEvent.mouseDown(view.measureHighlights()[1]);
    fireEvent.mouseUp(document.body);
    view.clickTestId('loop-toggle');
    view.clickTestId('edit-toggle');

    expect(screen.queryByTestId('measure-grid-panel')).toBeNull();
  });

  it('selects no loop by dragging while editing', async () => {
    const view = setupSongView({ route: PRACTICE });

    await view.loadSong();
    view.clickTestId('edit-toggle');

    const [a, b] = view.measureHighlights();

    fireEvent.mouseDown(a);
    fireEvent.mouseEnter(b);

    expect(screen.queryByText('Measure 1 - 2')).toBeNull();
  });

  it('still copies a Measure with Ctrl/Cmd-click while editing', async () => {
    const writeText = vi.fn();

    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

    const view = setupSongView({ route: PRACTICE });

    await view.loadSong(makeSong(), SINGLE_NOTE_CHART);
    view.clickTestId('edit-toggle');
    fireEvent.click(view.measureHighlights()[0], { metaKey: true });
    fireEvent.click(view.measureHighlights()[0], { ctrlKey: true });

    expect(writeText).toHaveBeenCalledTimes(2);
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^res=192/));
    expect(screen.queryByTestId('measure-grid-panel')).toBeNull();
  });

  describe('adding and removing Notes', () => {
    it('adds a Note on an empty Step and removes it again, redrawing the sheet', async () => {
      await openForEditing(0);

      const kicks = drawnNotes('kick');
      const snares = drawnNotes('snare');

      fireEvent.click(steps('kick')[2]);

      expect(stepsWithNotes('kick')).toEqual([2]);
      expect(drawnNotes('kick')).toBe(kicks + 1);

      fireEvent.click(steps('snare')[4]);

      expect(stepsWithNotes('snare')).toEqual([0, 8, 12]);
      expect(drawnNotes('snare')).toBe(snares - 1);

      fireEvent.click(steps('kick')[2]);

      expect(stepsWithNotes('kick')).toEqual([]);
      expect(drawnNotes('kick')).toBe(kicks);
    });

    it('removes an Off-grid Note', async () => {
      // At 192 ticks per Beat, tick 100 is on no Step of any Subdivision.
      await openForEditing(0, {
        chartText: DRUM_CHART.replace('192 = N 1 0', '100 = N 1 0'),
      });

      const snares = drawnNotes('snare');

      fireEvent.click(within(panel()).getByTestId('grid-off-grid-note'));

      expect(within(panel()).queryByTestId('grid-off-grid-note')).toBeNull();
      expect(drawnNotes('snare')).toBe(snares - 1);
    });

    it('replaces the Note on another Drum of the Lane, marking its Step until the cue ends', async () => {
      await openForEditing(0);

      fireEvent.click(steps('tom3')[2]);
      fireEvent.click(steps('crash')[2]);

      expect(stepsWithNotes('crash')).toEqual([2]);
      expect(stepsWithNotes('tom3')).toEqual([]);
      expect(drawnNotes('tom3')).toBe(0);
      expect(steps('tom3')[2]).toHaveAttribute('data-replaced', 'true');

      // jsdom has no AnimationEvent, so React listens for the prefixed name.
      fireEvent(
        steps('tom3')[2],
        new Event('webkitAnimationEnd', { bubbles: true }),
      );

      expect(steps('tom3')[2]).not.toHaveAttribute('data-replaced');
    });

    it('keeps the last Measure, and the panel on it, when every Note is removed', async () => {
      const view = await openForEditing(1);

      [0, 4, 8, 12].forEach((step) => fireEvent.click(steps('snare')[step]));

      expect(stepsWithNotes('snare')).toEqual([]);
      expect(within(panel()).getByText('Measure 2')).toBeInTheDocument();
      expect(view.measureHighlights()).toHaveLength(2);
    });

    describe('writing Articulations', () => {
      const gridNote = (drum: string, step: number) =>
        within(steps(drum)[step]).getByTestId('grid-note');
      // A Flam's grace note is drawn as a stave note of its own.
      const staveNotes = () =>
        document.querySelectorAll('.vf-stavenote').length;
      /** The Notes of Measure 0 in the latest save. */
      const savedMeasure0 = (view: SongViewHarness) =>
        (view.saveEditedDrumPartPayloads().at(-1) as SavePayload).editedDrumPart
          .measures[0];
      const accents = () =>
        document.querySelectorAll('.vf-accent-snare').length;
      /** Right-clicks `target` and picks `articulation` from the menu. */
      const pickArticulation = (target: HTMLElement, articulation: string) => {
        fireEvent.contextMenu(target);
        fireEvent.click(
          within(screen.getByRole('menu', { name: 'Articulation' })).getByRole(
            'menuitemradio',
            { name: articulation },
          ),
        );
      };

      it('writes the Articulation picked on right-click, saving and redrawing each time', async () => {
        const view = await openForEditing(0);
        const savedFirstSnare = () => savedMeasure0(view)[0];
        const unflammed = staveNotes();

        expect(accents()).toBe(0);

        pickArticulation(steps('snare')[0], 'Accent');

        expect(gridNote('snare', 0)).toHaveAttribute('data-accent', 'true');
        expect(accents()).toBe(1);
        expect(savedFirstSnare()).toEqual({
          ...plain(0, 'snare'),
          accent: true,
        });

        pickArticulation(steps('snare')[0], 'Flam');

        expect(gridNote('snare', 0)).toHaveAttribute('data-flam', 'true');
        expect(gridNote('snare', 0)).not.toHaveAttribute('data-accent');
        expect(accents()).toBe(0);
        expect(savedFirstSnare()).toEqual({ ...plain(0, 'snare'), flam: true });
        expect(staveNotes()).toBe(unflammed + 1);

        pickArticulation(steps('snare')[0], 'Normal');

        // Back to the Original Drum part's Note, so the Measure is no longer edited.
        expect(savedMeasure0(view)).toBeUndefined();
        expect(staveNotes()).toBe(unflammed);
        expect(stepsWithNotes('snare')).toEqual([0, 4, 8, 12]);
      });

      it('writes a Note with the picked Articulation on an empty Cell, undone in one step', async () => {
        await openForEditing(0);

        pickArticulation(steps('snare')[2], 'Ghost');

        expect(gridNote('snare', 2)).toHaveAttribute('data-ghost', 'true');
        expect(stepsWithNotes('snare')).toEqual([0, 2, 4, 8, 12]);

        fireEvent.click(within(panel()).getByTestId('grid-undo'));

        expect(stepsWithNotes('snare')).toEqual([0, 4, 8, 12]);
        expect(within(panel()).getByTestId('grid-undo')).toBeDisabled();
      });

      it('switches a kick Note between normal and double kick on right-click', async () => {
        const view = await openForEditing(0);
        const savedKick = () =>
          savedMeasure0(view).find((n) => n.drum === 'kick');

        fireEvent.click(steps('kick')[2]);
        fireEvent.contextMenu(steps('kick')[2]);

        expect(gridNote('kick', 2)).toHaveAttribute('data-double-kick', 'true');
        expect(savedKick()).toEqual({ ...plain(96, 'kick'), doubleKick: true });

        fireEvent.contextMenu(steps('kick')[2]);

        expect(gridNote('kick', 2)).not.toHaveAttribute('data-double-kick');
        expect(savedKick()).toEqual(plain(96, 'kick'));
      });

      it('writes the articulation of an Off-grid Note', async () => {
        await openForEditing(0, {
          chartText: DRUM_CHART.replace('192 = N 1 0', '100 = N 1 0'),
        });

        pickArticulation(
          within(panel()).getByTestId('grid-off-grid-note'),
          'Accent',
        );

        expect(
          within(within(panel()).getByTestId('grid-off-grid-note')).getByTestId(
            'grid-note',
          ),
        ).toHaveAttribute('data-accent', 'true');
      });
    });

    describe('saving the Edited Drum part', () => {
      // The Drum part keeps a Measure's Notes in tick order.
      const measure0WithKick = [
        plain(0, 'snare'),
        plain(96, 'kick'),
        ...[192, 384, 576].map((t) => plain(t, 'snare')),
      ];

      it('sends every edit of the difficulty, with its fingerprint, after each change', async () => {
        const view = await openForEditing(0);

        fireEvent.click(steps('kick')[2]);

        expect(view.saveEditedDrumPartPayloads()).toEqual([
          {
            id: 'song-1',
            difficulty: 'expert',
            editedDrumPart: {
              fingerprint: FINGERPRINT,
              measures: { 0: measure0WithKick },
            },
          },
        ]);

        fireEvent.click(screen.getByTestId('grid-next-measure'));
        fireEvent.click(steps('snare')[0]);

        expect(view.saveEditedDrumPartPayloads()).toHaveLength(2);
        expect(view.saveEditedDrumPartPayloads()[1]).toMatchObject({
          editedDrumPart: {
            measures: {
              0: measure0WithKick,
              1: [960, 1152, 1344].map((t) => plain(t, 'snare')),
            },
          },
        });
      });

      it('saves each undo and redo, from the panel', async () => {
        const view = await openForEditing(0);
        const undo = screen.getByTestId('grid-undo');
        const redo = screen.getByTestId('grid-redo');

        expect(undo).toBeDisabled();
        expect(redo).toBeDisabled();

        fireEvent.click(steps('kick')[2]);
        fireEvent.click(undo);

        expect(stepsWithNotes('kick')).toEqual([]);
        expect(drawnNotes('kick')).toBe(0);
        expect(undo).toBeDisabled();
        expect(view.saveEditedDrumPartPayloads()[1]).toMatchObject({
          editedDrumPart: { measures: {} },
        });

        fireEvent.click(redo);

        expect(stepsWithNotes('kick')).toEqual([2]);
        expect(drawnNotes('kick')).toBe(1);
        expect(redo).toBeDisabled();
        expect(view.saveEditedDrumPartPayloads()[2]).toMatchObject({
          editedDrumPart: { measures: { 0: measure0WithKick } },
        });
      });

      it('pastes a copied Measure onto another, from the panel, and saves it', async () => {
        const view = await openForEditing(0);
        const paste = () => screen.getByTestId('grid-paste-measure');

        expect(paste()).toBeDisabled();

        fireEvent.click(steps('kick')[2]);
        fireEvent.click(screen.getByTestId('grid-copy-measure'));
        fireEvent.click(screen.getByTestId('grid-next-measure'));
        fireEvent.click(steps('snare')[1]);
        fireEvent.click(paste());

        expect(stepsWithNotes('kick')).toEqual([2]);
        expect(stepsWithNotes('snare')).toEqual([0, 4, 8, 12]);
        expect(view.saveEditedDrumPartPayloads().at(-1)).toMatchObject({
          editedDrumPart: {
            measures: {
              0: measure0WithKick,
              1: measure0WithKick.map((note) =>
                plain(note.tick + 768, note.drum),
              ),
            },
          },
        });

        fireEvent.click(screen.getByTestId('grid-undo'));

        expect(stepsWithNotes('kick')).toEqual([]);
        expect(stepsWithNotes('snare')).toEqual([0, 1, 4, 8, 12]);
      });

      it('reverts the open Measure, and saves', async () => {
        const view = await openForEditing(0);
        const revert = () => screen.getByTestId('grid-revert-measure');

        expect(revert()).toBeDisabled();

        fireEvent.click(steps('kick')[2]);
        fireEvent.click(screen.getByTestId('grid-next-measure'));
        fireEvent.click(steps('snare')[0]);
        fireEvent.click(screen.getByTestId('grid-previous-measure'));
        fireEvent.click(revert());

        expect(stepsWithNotes('kick')).toEqual([]);
        expect(revert()).toBeDisabled();
        expect(
          (view.saveEditedDrumPartPayloads().at(-1) as SavePayload)
            .editedDrumPart.measures,
        ).toEqual({ 1: [960, 1152, 1344].map((t) => plain(t, 'snare')) });

        fireEvent.click(screen.getByTestId('grid-undo'));

        expect(stepsWithNotes('kick')).toEqual([2]);
      });

      it('reverts the whole Drum part once the drummer confirms', async () => {
        const view = await openForEditing(0);
        const revert = screen.getByTestId('grid-revert-drum-part');

        expect(revert).toBeDisabled();

        fireEvent.click(steps('kick')[2]);
        fireEvent.click(revert);
        fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

        expect(stepsWithNotes('kick')).toEqual([2]);

        fireEvent.click(revert);

        // The cancelled dialog may still be closing, so confirm in the newest.
        const confirms = await screen.findAllByRole('button', {
          name: 'Revert',
        });

        fireEvent.click(confirms.at(-1)!);

        await waitFor(() => {
          expect(stepsWithNotes('kick')).toEqual([]);
        });
        expect(revert).toBeDisabled();
        expect(view.saveEditedDrumPartPayloads().at(-1)).toMatchObject({
          editedDrumPart: { measures: {} },
        });

        fireEvent.click(screen.getByTestId('grid-undo'));

        expect(stepsWithNotes('kick')).toEqual([2]);
      });

      it('converts every tom 1 + snare to a Flam once the drummer confirms', async () => {
        const view = await openForEditing(0, {
          chartText: DRUM_CHART.replace(
            '  192 = N 1 0\n',
            '  192 = N 1 0\n  192 = N 2 0\n',
          ).replace('  960 = N 1 0\n', '  960 = N 1 0\n  960 = N 2 0\n'),
        });
        const tom1Before = stepsWithNotes('tom1');

        expect(tom1Before).toHaveLength(1);

        fireEvent.click(convertItem('Tom 1 + snare to Flam'));
        expect(
          await screen.findByRole('dialog', {
            name: 'Convert 2 tom 1 + snare pairs in 2 Measures to Flams?',
          }),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(stepsWithNotes('tom1')).toEqual(tom1Before);
        expect(view.saveEditedDrumPartPayloads()).toEqual([]);

        fireEvent.click(convertItem('Tom 1 + snare to Flam'));
        await confirmConversion(
          'Convert 2 tom 1 + snare pairs in 2 Measures to Flams?',
        );

        await waitFor(() => {
          expect(stepsWithNotes('tom1')).toEqual([]);
        });
        expect(
          (view.saveEditedDrumPartPayloads().at(-1) as SavePayload)
            .editedDrumPart.measures,
        ).toEqual({
          0: [
            plain(0, 'snare'),
            { ...plain(192, 'snare'), flam: true },
            plain(384, 'snare'),
            plain(576, 'snare'),
          ],
          1: [
            plain(768, 'snare'),
            { ...plain(960, 'snare'), flam: true },
            plain(1152, 'snare'),
            plain(1344, 'snare'),
          ],
        });

        fireEvent.click(screen.getByTestId('grid-undo'));

        expect(stepsWithNotes('tom1')).toEqual(tom1Before);
      });

      it('names a single tom 1 + snare pair in the singular', async () => {
        await openForEditing(0, {
          chartText: DRUM_CHART.replace(
            '  192 = N 1 0\n',
            '  192 = N 1 0\n  192 = N 2 0\n',
          ),
        });

        fireEvent.click(convertItem('Tom 1 + snare to Flam'));

        expect(
          await screen.findByRole('dialog', {
            name: 'Convert 1 tom 1 + snare pair in 1 Measure to a Flam?',
          }),
        ).toBeInTheDocument();
      });

      it.each([
        { song: {}, reason: 'No tom 1 + snare to convert' },
        {
          song: { proDrums: false },
          reason: "This Chart doesn't tell tom 1 from hihat",
        },
        {
          song: { proDrums: false, fiveLaneDrums: true },
          reason: 'This Chart has no tom 1',
        },
      ])(
        'says why tom 1 + snare can\'t be converted: "$reason"',
        async ({ song, reason }) => {
          await openForEditing(0, { song });

          const item = convertItem('Tom 1 + snare to Flam');

          expect(item).toHaveAttribute('aria-disabled', 'true');
          expect(within(item).getByText(reason)).toBeInTheDocument();
        },
      );

      it('converts every tom 2 to tom 3 once the drummer confirms', async () => {
        const view = await openForEditing(0, {
          chartText: DRUM_CHART.replace(
            '  192 = N 1 0\n',
            '  192 = N 3 0\n',
          ).replace('  960 = N 1 0\n', '  960 = N 3 0\n'),
        });
        const title = 'Convert 2 tom 2 Notes in 2 Measures to tom 3?';
        const tom2Before = stepsWithNotes('tom2');

        expect(tom2Before).toHaveLength(1);

        fireEvent.click(convertItem('Tom 2 to tom 3'));

        const dialog = await screen.findByRole('dialog', { name: title });

        expect(dialog).toHaveTextContent(
          'Tom 2 Notes in the Drum part of this difficulty move to tom 3. You can undo this.',
        );
        expect(dialog).not.toHaveTextContent('already has');
        expect(dialog).not.toHaveTextContent('will stay');
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

        expect(stepsWithNotes('tom2')).toEqual(tom2Before);
        expect(view.saveEditedDrumPartPayloads()).toEqual([]);

        fireEvent.click(convertItem('Tom 2 to tom 3'));
        await confirmConversion(title);

        await waitFor(() => {
          expect(stepsWithNotes('tom3')).toEqual(tom2Before);
        });
        expect(stepsWithNotes('tom2')).toEqual([]);
        expect(
          (view.saveEditedDrumPartPayloads().at(-1) as SavePayload)
            .editedDrumPart.measures,
        ).toEqual({
          0: [
            plain(0, 'snare'),
            plain(192, 'tom3'),
            plain(384, 'snare'),
            plain(576, 'snare'),
          ],
          1: [
            plain(768, 'snare'),
            plain(960, 'tom3'),
            plain(1152, 'snare'),
            plain(1344, 'snare'),
          ],
        });

        fireEvent.click(screen.getByTestId('grid-undo'));

        expect(stepsWithNotes('tom2')).toEqual(tom2Before);
        expect(view.saveEditedDrumPartPayloads().at(-1)).toMatchObject({
          editedDrumPart: { measures: {} },
        });
      });

      it.each([
        {
          counts: 'one',
          chartText: DRUM_CHART.replace(
            '  192 = N 1 0\n',
            '  192 = N 3 0\n',
          ).replace('  384 = N 1 0\n', '  384 = N 3 0\n  384 = N 4 0\n'),
          title: 'Convert 1 tom 2 Note in 1 Measure to tom 3?',
          tom3: 'This Drum part already has 1 tom 3 Note, so it may use three toms.',
          staying:
            '1 tom 2 Note will stay, because a crash or tom 3 is written at the same moment.',
        },
        {
          counts: 'several',
          chartText: DRUM_CHART.replace('  192 = N 1 0\n', '  192 = N 3 0\n')
            .replace('  384 = N 1 0\n', '  384 = N 3 0\n  384 = N 4 0\n')
            .replace('  768 = N 1 0\n', '  768 = N 3 0\n  768 = N 4 0\n')
            .replace('  960 = N 1 0\n', '  960 = N 3 0\n'),
          title: 'Convert 2 tom 2 Notes in 2 Measures to tom 3?',
          tom3: 'This Drum part already has 2 tom 3 Notes, so it may use three toms.',
          staying:
            '2 tom 2 Notes will stay, because a crash or tom 3 is written at the same moment.',
        },
      ])(
        'warns about the tom 3 Notes already there and the tom 2 Notes that stay, with $counts of each',
        async ({ chartText, title, tom3, staying }) => {
          await openForEditing(0, { chartText });

          fireEvent.click(convertItem('Tom 2 to tom 3'));

          const dialog = await screen.findByRole('dialog', { name: title });

          expect(within(dialog).getByText(tom3)).toBeInTheDocument();
          expect(within(dialog).getByText(staying)).toBeInTheDocument();
        },
      );

      it.each([
        { song: {}, chartText: DRUM_CHART, reason: 'No tom 2 to convert' },
        {
          song: {},
          chartText: DRUM_CHART.replace(
            '  192 = N 1 0\n',
            '  192 = N 3 0\n  192 = N 4 0\n',
          ),
          reason: 'Every tom 2 is at the same moment as a crash or tom 3',
        },
        {
          song: { proDrums: false },
          chartText: DRUM_CHART,
          reason: "This Chart doesn't tell tom 2 from ride",
        },
        {
          song: { proDrums: false, fiveLaneDrums: true },
          chartText: DRUM_CHART,
          reason: 'This Chart has no tom 1',
        },
      ])(
        'says why tom 2 can\'t be converted: "$reason"',
        async ({ song, chartText, reason }) => {
          await openForEditing(0, { song, chartText });

          const item = convertItem('Tom 2 to tom 3');

          expect(item).toHaveAttribute('aria-disabled', 'true');
          expect(within(item).getByText(reason)).toBeInTheDocument();

          fireEvent.click(item);

          expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        },
      );

      it('starts with nothing to undo or redo when the Song opens again', async () => {
        const view = await openForEditing(0);

        fireEvent.click(steps('kick')[2]);

        const [{ editedDrumPart }] =
          view.saveEditedDrumPartPayloads() as SavePayload[];

        view.clickTestId('back-button');
        view.clickTestId('reopen-song');
        await view.loadSong(
          makeSong({ editedDrumParts: { expert: editedDrumPart } }),
        );
        view.clickTestId('edit-toggle');
        fireEvent.click(view.measureHighlights()[0]);

        expect(stepsWithNotes('kick')).toEqual([2]);
        expect(screen.getByTestId('grid-undo')).toBeDisabled();
        expect(screen.getByTestId('grid-redo')).toBeDisabled();
      });

      it('tells the drummer when a save fails', async () => {
        const view = await openForEditing(0);

        fireEvent.click(steps('kick')[2]);
        await act(async () => {
          view.ipc.emit('save-edited-drum-part', { error: 'disk full' });
        });

        expect(
          await screen.findByText("Couldn't save your edit"),
        ).toBeInTheDocument();
      });
    });

    describe('judging Hits while looping', () => {
      const keyboard = { kit: { kick: ['keyboard:KeyF'] } };

      async function playKickOnFirstBeat(view: SongViewHarness) {
        view.clickPlay();
        await view.advancePlayback(0.01);
        await view.pressKey('KeyF');
        await view.advancePlayback(0.2);
      }

      it('lands a Hit on a Note just added', async () => {
        const view = await openForEditing(0, { keyboard });

        // Swap the snare on the first Beat for a kick.
        fireEvent.click(steps('snare')[0]);
        fireEvent.click(steps('kick')[0]);
        await playKickOnFirstBeat(view);

        expect(document.querySelectorAll('.vf-note-hit')).toHaveLength(1);
      });

      it('lands no Hit for the same kick without the edit', async () => {
        const view = await openForEditing(0, { keyboard });

        await playKickOnFirstBeat(view);

        expect(document.querySelectorAll('.vf-note-hit')).toHaveLength(0);
      });
    });
  });

  describe('changing a Subdivision', () => {
    const pickers = () =>
      within(panel()).getAllByRole<HTMLSelectElement>('combobox', {
        name: /Subdivision/,
      });

    it('changes only the Grid, and writes Notes on the new Steps', async () => {
      await openForEditing(0);

      const snares = drawnNotes('snare');

      fireEvent.change(pickers()[0], { target: { value: '3' } });

      // Each snare stays on the first Step of its Beat.
      expect(stepsWithNotes('snare')).toEqual([0, 3, 7, 11]);
      expect(drawnNotes('snare')).toBe(snares);

      // The second Step of an 8th-note triplet.
      fireEvent.click(steps('kick')[1]);

      expect(stepsWithNotes('kick')).toEqual([1]);
      expect(pickers()[0]).toHaveValue('3');
    });

    it('is not a change undo takes back', async () => {
      await openForEditing(0);

      fireEvent.change(pickers()[0], { target: { value: '3' } });

      expect(screen.getByTestId('grid-undo')).toBeDisabled();
    });

    it('is not saved', async () => {
      const view = await openForEditing(0);

      fireEvent.change(pickers()[0], { target: { value: '3' } });

      expect(view.saveEditedDrumPartPayloads()).toEqual([]);
    });

    it('stays as chosen when a Note change is undone', async () => {
      await openForEditing(0);

      // Choose a Subdivision before and after the Note change.
      fireEvent.change(pickers()[0], { target: { value: '3' } });
      fireEvent.click(steps('kick')[1]);
      fireEvent.change(pickers()[1], { target: { value: '6' } });
      fireEvent.click(screen.getByTestId('grid-undo'));

      expect(stepsWithNotes('kick')).toEqual([]);
      expect(pickers().map((picker) => picker.value)).toEqual([
        '3',
        '6',
        '4',
        '4',
      ]);
    });

    it('resets to the default when the Measure opens again', async () => {
      const view = await openForEditing(0);

      fireEvent.change(pickers()[0], { target: { value: '8' } });
      fireEvent.click(screen.getByTestId('grid-close'));
      fireEvent.click(view.measureHighlights()[0]);

      expect(pickers().map((picker) => picker.value)).toEqual([
        '4',
        '4',
        '4',
        '4',
      ]);
    });

    it('resets to the default when the open Measure is clicked again', async () => {
      const view = await openForEditing(0);

      fireEvent.change(pickers()[0], { target: { value: '8' } });
      fireEvent.click(view.measureHighlights()[0]);

      expect(pickers()[0]).toHaveValue('4');
    });
  });
});

describe('playing a stored Edited Drum part', () => {
  // Measure 0 of DRUM_CHART with its snare on the second Beat swapped for a kick.
  const edited: EditedDrumPart = {
    fingerprint: FINGERPRINT,
    measures: {
      0: [plain(0, 'snare'), plain(192, 'kick'), plain(384, 'snare')],
    },
  };
  const drawnNotes = (drum: string) =>
    document.querySelectorAll(`.vf-note-${drum}`).length;

  it.each([
    ['Practice mode', '/song-1?gameMode=practice'],
    ['Perform mode', '/song-1'],
  ])('plays the edits in %s', async (_mode, route) => {
    const view = setupSongView({ route });

    await view.loadSong(makeSong({ editedDrumParts: { expert: edited } }));

    expect(drawnNotes('kick')).toBe(1);
    expect(drawnNotes('snare')).toBe(6);
  });

  it('plays only the edits of the difficulty on screen', async () => {
    const view = setupSongView();

    await view.loadSong(makeSong({ editedDrumParts: { hard: edited } }));

    expect(drawnNotes('kick')).toBe(0);
    expect(drawnNotes('snare')).toBe(8);
  });

  it('plays the Original Drum part in place of an Outdated Edited Drum part', async () => {
    const view = setupSongView();

    await view.loadSong(
      makeSong({ editedDrumParts: { expert: edited } }),
      DRUM_CHART,
      { ...FINGERPRINT, chartHash: 'another-chart' },
    );

    expect(drawnNotes('kick')).toBe(0);
    expect(drawnNotes('snare')).toBe(8);
  });

  it("plays the Original Drum part when the edits don't fit it", async () => {
    const view = setupSongView();
    const misplaced = { ...edited, measures: { 0: [plain(768, 'kick')] } };

    await view.loadSong(makeSong({ editedDrumParts: { expert: misplaced } }));

    expect(drawnNotes('kick')).toBe(0);
    expect(drawnNotes('snare')).toBe(8);
  });

  /** Plays a whole Perform run over `song`, with no hits. */
  async function performOn(
    song: ReturnType<typeof makeSong>,
    fingerprint = FINGERPRINT,
  ) {
    const view = setupSongView({ settings: { countIn: false } });

    await view.loadSong(song, DRUM_CHART, fingerprint);
    view.clickPlay();
    await view.finishSong();

    return view;
  }

  it('records a Perform run on the edits to their own High score', async () => {
    const view = await performOn(
      makeSong({ editedDrumParts: { expert: edited } }),
    );

    expect(view.recordScorePayloads()).toEqual([
      {
        id: 'song-1',
        difficulty: 'expert',
        // The edits hold 7 Notes, where the Original Drum part holds 8.
        score: { hitNotes: 0, totalNotes: 7, falseHits: 0 },
        drumPart: { kind: 'edited', fingerprint: FINGERPRINT },
      },
    ]);
  });

  it('records a run to the Original High score when the edits are Outdated', async () => {
    const view = await performOn(
      makeSong({ editedDrumParts: { expert: edited } }),
      { ...FINGERPRINT, chartHash: 'another-chart' },
    );

    expect(view.recordScorePayloads()).toEqual([
      expect.objectContaining({ drumPart: { kind: 'original' } }),
    ]);
  });

  it('shows an Edited tag while performing the edits', async () => {
    const view = setupSongView();

    await view.loadSong(makeSong({ editedDrumParts: { expert: edited } }));

    expect(screen.getByTestId('edited-tag')).toHaveTextContent('Edited');
  });

  it('shows no Edited tag on the Original Drum part', async () => {
    const view = setupSongView();

    await view.loadSong(
      makeSong({ editedDrumParts: { expert: edited } }),
      DRUM_CHART,
      { ...FINGERPRINT, chartHash: 'another-chart' },
    );

    expect(screen.queryByTestId('edited-tag')).toBeNull();
  });

  it('keeps editing on top of the stored edits', async () => {
    const view = setupSongView({
      route: '/song-1?gameMode=practice',
      settings: { countIn: false },
    });

    await view.loadSong(makeSong({ editedDrumParts: { expert: edited } }));
    view.clickTestId('edit-toggle');
    fireEvent.click(view.measureHighlights()[1]);
    fireEvent.click(steps('snare')[0]);

    expect(view.saveEditedDrumPartPayloads()).toMatchObject([
      {
        editedDrumPart: {
          measures: {
            0: edited.measures[0],
            1: [960, 1152, 1344].map((t) => plain(t, 'snare')),
          },
        },
      },
    ]);
  });
});

/**
 * Waits for a notification to close, ending each step of its closing motion,
 * which jsdom never ends by itself.
 */
async function waitForNoticeToClose(title: string) {
  await waitFor(() => {
    const notice = screen
      .queryByText(title)
      ?.closest('.ant-notification-notice');

    if (notice) {
      fireEvent.transitionEnd(notice);
      fireEvent.animationEnd(notice);
    }

    expect(screen.queryByText(title)).toBeNull();
  });
}

describe('an Outdated Edited Drum part', () => {
  const PRACTICE = '/song-1?gameMode=practice';
  const outdated: EditedDrumPart = {
    fingerprint: { ...FINGERPRINT, chartHash: 'an-older-chart' },
    measures: { 0: [plain(0, 'kick')] },
  };
  const discardPayloads = (view: SongViewHarness) =>
    view.ipc.sent
      .filter((s) => s.channel === 'discard-edited-drum-part')
      .map((s) => s.args[0]);

  async function openOutdated(route = PRACTICE) {
    const view = setupSongView({ route, settings: { countIn: false } });

    await view.loadSong(makeSong({ editedDrumParts: { expert: outdated } }));

    return view;
  }

  it('shows a notice with a "Discard edits" action when the Song opens', async () => {
    await openOutdated();

    expect(
      await screen.findByText('Your edits are outdated'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Discard edits' }),
    ).toBeInTheDocument();
  });

  it('shows no notice for edits that still fit the Chart', async () => {
    const view = setupSongView({ route: PRACTICE });

    await view.loadSong(
      makeSong({
        editedDrumParts: { expert: { ...outdated, fingerprint: FINGERPRINT } },
      }),
    );

    expect(screen.queryByText('Your edits are outdated')).toBeNull();
    expect(screen.getByTestId('edit-toggle')).toBeEnabled();
  });

  it('disables the Edit toggle until the edits are discarded', async () => {
    const view = await openOutdated();

    expect(screen.getByTestId('edit-toggle')).toBeDisabled();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Discard edits' }),
    );

    expect(discardPayloads(view)).toEqual([
      { id: 'song-1', difficulty: 'expert' },
    ]);
    expect(screen.getByTestId('edit-toggle')).toBeDisabled();

    await act(async () => {
      view.ipc.emit('discard-edited-drum-part', makeSong());
    });

    expect(screen.getByTestId('edit-toggle')).toBeEnabled();
    await waitForNoticeToClose('Your edits are outdated');
  });

  it('saves new edits against the current Chart once discarded', async () => {
    const view = await openOutdated();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Discard edits' }),
    );
    await act(async () => {
      view.ipc.emit('discard-edited-drum-part', makeSong());
    });
    view.clickTestId('edit-toggle');
    fireEvent.click(view.measureHighlights()[0]);
    fireEvent.click(steps('kick')[2]);

    expect(view.saveEditedDrumPartPayloads()).toMatchObject([
      {
        difficulty: 'expert',
        editedDrumPart: {
          fingerprint: FINGERPRINT,
          measures: { 0: expect.not.arrayContaining([plain(0, 'kick')]) },
        },
      },
    ]);
  });

  it('discards once however often the action is clicked', async () => {
    const view = await openOutdated();
    const discard = await screen.findByRole('button', {
      name: 'Discard edits',
    });

    fireEvent.click(discard);
    fireEvent.click(discard);

    expect(discardPayloads(view)).toHaveLength(1);
  });

  it('keeps the Edit toggle disabled when discarding fails', async () => {
    const view = await openOutdated();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Discard edits' }),
    );
    await act(async () => {
      view.ipc.emit('discard-edited-drum-part', { error: 'disk full' });
    });

    expect(
      await screen.findByText("Couldn't discard your edits"),
    ).toBeInTheDocument();
    expect(screen.getByTestId('edit-toggle')).toBeDisabled();
  });

  it('shows the notice in Perform mode too', async () => {
    await openOutdated('/song-1');

    expect(
      await screen.findByText('Your edits are outdated'),
    ).toBeInTheDocument();
  });
});
