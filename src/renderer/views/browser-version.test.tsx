import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BROWSER_CAPABILITIES } from '../capabilities';
import {
  makeEnchorChart,
  makeListSong,
  setupApp,
  setupSongListView,
  setupSongView,
} from './test-support';

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 85,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        key: index,
        start: index * 85,
        size: 85,
      })),
    measureElement: () => {},
    scrollToIndex: () => {},
    options: { scrollMargin: 0 },
  }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const capabilities = BROWSER_CAPABILITIES;

describe('the browser version', () => {
  it('points an empty Library to searching Enchor instead of a folder', async () => {
    const view = setupSongListView({
      capabilities,
      online: [makeEnchorChart('a')],
    });

    view.loadSongs([], null);

    expect(screen.getByText('Your Library is empty.')).toBeInTheDocument();
    expect(screen.queryByText('Select folder')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Search Enchor' }));

    expect(await screen.findByText('Name a')).toBeInTheDocument();
  });

  it('opens a Song in Practice mode without asking for a mode', async () => {
    const app = setupApp(capabilities);

    app.emit('load-song-list', {
      songs: [makeListSong('a')],
      lastOpenedPath: null,
    });
    fireEvent.click(screen.getByTestId('song-item-a'));

    expect(await screen.findByTestId('loop-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('edit-toggle')).toBeInTheDocument();
    expect(
      screen.queryByTestId('game-mode-selector-modal'),
    ).not.toBeInTheDocument();
  });

  it.each(['/song-1', '/song-1?gameMode=perform'])(
    'opens %s in Practice mode, as there is no Perform mode',
    async (route) => {
      const view = setupSongView({ capabilities, route });

      await view.loadSong();

      expect(screen.getByTestId('loop-toggle')).toBeInTheDocument();
    },
  );

  it('lists a Song without its High score', () => {
    const view = setupSongListView({ capabilities });

    view.loadSongs([makeListSong('a')], null);

    expect(view.row('a').getByText('expert')).toBeInTheDocument();
    expect(view.row('a').queryByTestId('stars')).not.toBeInTheDocument();
  });

  it("offers only to remove the download in a Song's menu", () => {
    const view = setupSongListView({ capabilities });

    view.loadSongs([makeListSong('a')], null);
    view.openSongMenu('a');

    expect(screen.getByText('Remove download')).toBeInTheDocument();
    expect(screen.queryByText('Open song directory')).not.toBeInTheDocument();
    expect(screen.queryByText('Split stems')).not.toBeInTheDocument();
  });

  it('keeps a Song in the Library if its download cannot be removed', () => {
    const view = setupSongListView({ capabilities });

    view.loadSongs([makeListSong('a')], null);
    view.openSongMenu('a');
    fireEvent.click(screen.getByText('Remove download'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    view.emit('remove-download', { error: 'blocked' });

    expect(
      screen.getByText("Couldn't remove the download"),
    ).toBeInTheDocument();
    expect(screen.getByTestId('song-item-a')).toBeInTheDocument();
  });

  it('offers no folder, input or stem splitting settings', () => {
    const view = setupSongListView({ capabilities });

    view.loadSongs([], null);
    view.openSettings();

    expect(screen.getByText('Discord')).toBeInTheDocument();
    expect(screen.queryByText('Select folder')).not.toBeInTheDocument();
    expect(screen.queryByTestId('setup-input')).not.toBeInTheDocument();
    expect(screen.queryByText(/stem splitter/i)).not.toBeInTheDocument();
  });

  it('says so when the Player data cannot be exported, and lets it be retried', () => {
    const view = setupSongListView({ capabilities });

    view.loadSongs([], null);
    view.openSettings();

    const button = screen.getByRole('button', { name: 'Export Player data' });

    fireEvent.click(button);
    expect(button).toBeDisabled();

    view.emit('export-player-data', { error: 'blocked' });
    expect(
      screen.getByText("Couldn't export your Player data"),
    ).toBeInTheDocument();
    expect(button).toBeEnabled();
  });

  it('says so when the Player data cannot be imported, and lets it be retried', async () => {
    const view = setupSongListView({ capabilities });

    view.loadSongs([makeListSong('a')], null);
    view.openSettings();

    const button = screen.getByRole('button', { name: 'Import Player data' });
    const file = { format: 'sightkick-player-data', version: 1, songs: {} };

    fireEvent.change(screen.getByTestId('player-data-file'), {
      target: { files: [new File(['{}'], 'player-data.json')] },
    });
    expect(button).toBeDisabled();

    // Nothing is replaced, so there is nothing to warn about.
    view.emit('check-player-data-file', { file, replacedDrumParts: 0 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(view.sentChannels()).toContain('import-player-data');

    view.emit('import-player-data', { error: 'blocked' });
    expect(
      screen.getByText("Couldn't import your Player data"),
    ).toBeInTheDocument();
    expect(screen.getByTestId('song-item-a')).toBeInTheDocument();
    expect(button).toBeEnabled();
  });

  it('offers no PDF export', async () => {
    const view = setupSongView({
      capabilities,
      route: '/song-1?gameMode=practice',
    });

    await view.loadSong();
    view.openSettings();

    expect(screen.getByText('Discord')).toBeInTheDocument();
    expect(screen.queryByTestId('export-pdf')).not.toBeInTheDocument();
  });

  it('does not check for app updates', () => {
    const app = setupApp(capabilities);

    expect(app.sentChannels()).toContain('load-song-list');
    expect(app.sentChannels()).not.toContain('check-update');
  });

  it('does not mention folders when the Library cannot be read', () => {
    const view = setupSongListView({ capabilities });

    view.emit('load-song-list', { error: 'blocked' });

    expect(screen.getByText("Couldn't load your songs")).toBeInTheDocument();
    expect(screen.queryByText(/folder/i)).not.toBeInTheDocument();
  });

  it('downloads a Song without a folder', async () => {
    const view = setupSongListView({
      capabilities,
      online: [makeEnchorChart('a')],
    });

    view.loadSongs([], null);
    view.selectMode('online');

    fireEvent.click(await screen.findByTestId('download-button'));

    expect(screen.getByTestId('downloading-indicator')).toBeInTheDocument();
    expect(view.sentChannels()).toContain('download-song');
  });
});

describe('searching Enchor without a connection', () => {
  it('says that it needs one, until a search succeeds', async () => {
    const view = setupSongListView();
    const online = window.fetch;

    view.loadSongs([], '/music');
    // What a browser's fetch does when it can't reach the network.
    vi.stubGlobal('fetch', () =>
      Promise.reject(new TypeError('Failed to fetch')),
    );
    view.selectMode('online');

    expect(
      await screen.findByText('Searching needs an internet connection.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('No songs match your filter.'),
    ).not.toBeInTheDocument();

    vi.stubGlobal('fetch', online);
    view.search('name');

    expect(
      await screen.findByText('No songs match your filter.'),
    ).toBeInTheDocument();
  });
});
