import { fireEvent, screen, waitFor } from '@testing-library/react';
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

    expect(await screen.findByTestId('edit-toggle')).toBeInTheDocument();
    expect(
      screen.queryByTestId('game-mode-selector-modal'),
    ).not.toBeInTheDocument();
  });

  it('lists a Song without its High score or a menu', () => {
    const view = setupSongListView({ capabilities });

    view.loadSongs([makeListSong('a')], null);

    expect(view.row('a').getByText('expert')).toBeInTheDocument();
    expect(
      screen.getByTestId('song-item-a').querySelector('[data-icon="star"]'),
    ).toBeNull();
    expect(
      view.row('a').queryByTestId('song-menu-trigger'),
    ).not.toBeInTheDocument();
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

  it('offers no download yet', async () => {
    const view = setupSongListView({
      capabilities,
      online: [makeEnchorChart('a')],
    });

    view.loadSongs([], null);
    view.selectMode('online');

    expect(await screen.findByText('Name a')).toBeInTheDocument();
    expect(screen.queryByTestId('download-button')).not.toBeInTheDocument();

    view.press('down');
    view.press('confirm');

    expect(view.sentChannels()).not.toContain('download-song');
  });
});

describe('searching Enchor without a connection', () => {
  it('says that it needs one, until a search succeeds', async () => {
    const view = setupSongListView({ online: [makeEnchorChart('a')] });
    const online = window.fetch;

    view.loadSongs([], '/music');
    // What a browser's fetch does when it can't reach the network.
    vi.stubGlobal('fetch', () =>
      Promise.reject(new TypeError('Failed to fetch')),
    );
    view.selectMode('online');

    expect(
      await screen.findByText('Searching Enchor needs an internet connection.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('No songs match your filter.'),
    ).not.toBeInTheDocument();

    vi.stubGlobal('fetch', online);
    view.search('name');

    expect(await screen.findByText('Name a')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByText('Searching Enchor needs an internet connection.'),
      ).not.toBeInTheDocument(),
    );
  });
});
