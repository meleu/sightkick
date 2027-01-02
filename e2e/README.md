# End-to-end tests (Playwright)

The desktop app's tests launch the **real built Electron app** and drive it through Playwright's
Electron support. They cover the integration that the jsdom/Vitest suite has to mock
away: the real main↔renderer IPC boundary, electron-store persistence, the on-disk
chart scan pipeline, and **real VexFlow SVG layout**.

## Running

```bash
yarn test:e2e        # builds the app, then runs the e2e suite
yarn test:e2e:only   # runs against the existing ./out build (skip the build)
```

A desktop window opens while the suite runs (it is started minimized). On a headless
Linux CI runner, wrap the command in `xvfb-run`.

## How fixtures work

`support.ts#launchApp` builds a throwaway library on disk for each run:

- a `song.ini` + a hand-written `notes.chart` (plain-text `.chart`) with an
  Expert drums track and **no audio stems** — keeping `SongView` off the audio path.
- a fresh `--user-data-dir` whose `config.json` optionally seeds
  `lastOpenedPath`, so the seeded-library test can rescan without the native folder
  dialog.

`support.ts#restartApp` closes the app and starts it again on the same user data
and library, for tests of what survives a restart.

Everything else (gameplay scoring, the input bus, the playhead engine, settings
wiring) is covered far faster and more deterministically by the Vitest suite.

## The browser version

`e2e/web/` holds separate tests for the browser version. They serve the real web
build from a sub-path, as it is published, and open it in Chromium twice: with a
computer-sized screen and a mouse, and with a smartphone-sized landscape screen and
touch. Only Enchor's responses are faked (`web/support.ts#fakeEnchor`), including the `.sng` files,
which `web/sng.ts` packs. Unpacking, browser storage and Opus decoding are real. The audio in
`web/fixtures/` is a steady tone per file, so tests can tell what is heard and at what pitch. The
screen wake lock and leaving the app are faked too, since a test can't observe the real ones. So is
an edit that can't be saved. A download that doesn't fit is real: `web/storage.e2e.ts` lowers the
browser's quota through its debugging protocol, and keeps the storage on disk, since the in-memory
one never frees the space of deleted files.

`web/fit.e2e.ts` changes the screen size itself, to check that the sheet music fits and that the
playhead and Measures line up with the real layout.

`web/counts.e2e.ts` and `web/lyrics.e2e.ts` check with the real layout that Counts and Lyrics don't
overlap each other or anything else on the sheet music, from the lowest kicks of their own row to the
highest crashes of the next one, and that their Measure's box holds them. The second also opens a real Chart,
`pneuma.chart`, on a narrow screen. Both measure them at rest, without the pulse of the one at the
playhead.

`web/below-staff.e2e.ts` plays a Song and checks how Counts and Lyrics look before, at and after the
playhead.

`web/settings.e2e.ts` changes the settings of an open Song. It reads the page right before each paint, to
check that a control shows its new state before the sheet music is redrawn, and it watches for CSS
animations, transitions and button ripples, to check that antd runs none. Enchor never answers in its test of the loading
spinner.

`web/layout.e2e.ts` goes through every screen at smartphone, tablet and computer sizes, and fails if a
control is cut off, covered, or reached only by scrolling sideways. When you add a control that needs
opening first, such as one in a new dialog, open it there too.

`web/install.e2e.ts` covers installing, opening offline and updating. Service workers are blocked in every
other test, so that no stored copy of the app gets in the way. `web/publish.ts` serves a copy of the
build from its own port, where a test can publish a new version.

```bash
yarn playwright install chromium   # once
yarn test:e2e:web                  # builds the web app, then runs both projects
```

To run one file in one project, write the project with `=`. After a space, Playwright reads the file as
a second project:

```bash
yarn test:e2e:web --project=smartphone edit.e2e.ts
```

Press things with the `press` fixture, which taps or clicks depending on the project.
Playwright can't drag or hold a finger, so `dragFinger` and `longPress` in `web/support.ts` send the
touches through the browser's debugging protocol.
