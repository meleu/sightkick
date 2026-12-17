import { afterEach, describe, expect, it } from 'vitest';
import {
  assetUrlToFilePath,
  chartGlobPattern,
  isUnderDirectory,
  resolveAssetFilePath,
  resolveHtmlPath,
  toAssetUrl,
} from './util';

describe('chartGlobPattern', () => {
  it('keeps forward-slash roots intact', () => {
    expect(chartGlobPattern('/songs/rock')).toBe(
      '/songs/rock/**/{notes.mid,notes.chart}',
    );
  });

  it('converts Windows backslash roots to forward slashes', () => {
    expect(chartGlobPattern('D:\\a\\sightkick\\library')).toBe(
      'D:/a/sightkick/library/**/{notes.mid,notes.chart}',
    );
  });
});

describe('sightkick:// urls', () => {
  const POSIX = '/songs/My Song/drums.ogg';
  const WINDOWS = 'C:\\Users\\me\\My Song\\drums.ogg';

  it('fully percent-encodes the absolute path behind a host', () => {
    expect(toAssetUrl(POSIX)).toBe(
      'sightkick://local/%2Fsongs%2FMy%20Song%2Fdrums.ogg',
    );
    expect(toAssetUrl(WINDOWS)).toBe(
      'sightkick://local/C%3A%5CUsers%5Cme%5CMy%20Song%5Cdrums.ogg',
    );
  });

  it('round-trips through browser url canonicalization', () => {
    for (const original of [POSIX, WINDOWS]) {
      const canonical = new URL(toAssetUrl(original)).href;

      expect(canonical).toBe(toAssetUrl(original));
      expect(assetUrlToFilePath(canonical)).toBe(original);
    }
  });
});

describe('isUnderDirectory', () => {
  it('accepts a directory nested inside the root', () => {
    expect(isUnderDirectory('/songs/rock/track', '/songs')).toBe(true);
  });

  it('accepts the root directory itself', () => {
    expect(isUnderDirectory('/songs', '/songs')).toBe(true);
  });

  it('rejects a sibling escaping via ..', () => {
    expect(isUnderDirectory('/other/track', '/songs')).toBe(false);
  });
});

describe('resolveAssetFilePath', () => {
  const root = '/library';

  it('resolves an asset inside the library root', () => {
    const url = toAssetUrl('/library/My Song/drums.ogg');

    expect(resolveAssetFilePath(url, root)).toBe('/library/My Song/drums.ogg');
  });

  it('rejects a path outside the library root', () => {
    const url = toAssetUrl('/etc/passwd');

    expect(resolveAssetFilePath(url, root)).toBeUndefined();
  });

  it('rejects a traversal escape out of the root', () => {
    const url = toAssetUrl('/library/../etc/passwd');

    expect(resolveAssetFilePath(url, root)).toBeUndefined();
  });

  it('rejects everything when no library root is set', () => {
    const url = toAssetUrl('/library/My Song/drums.ogg');

    expect(resolveAssetFilePath(url, undefined)).toBeUndefined();
  });
});

describe('resolveHtmlPath', () => {
  const original = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = original;
  });

  it('uses the dev renderer URL in development', () => {
    process.env.NODE_ENV = 'development';
    process.env.ELECTRON_RENDERER_URL = 'http://localhost:1234';

    expect(resolveHtmlPath('index.html')).toBe('http://localhost:1234');
  });

  it('resolves a file URL outside development', () => {
    process.env.NODE_ENV = 'production';

    expect(resolveHtmlPath('index.html')).toMatch(
      /^file:\/\/.*renderer\/index\.html$/,
    );
  });
});
