import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { extname, join } from 'path';
import { writeServiceWorker } from '../../scripts/service-worker.mts';

const ROOT = join(__dirname, '../..');
const SUB_PATH = '/sightkick/';
const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

/**
 * Serves a copy of the built app from a site of its own, where a test can
 * publish new versions. A version is told apart by the title of its page.
 */
export async function publishApp(title: string) {
  const dir = mkdtempSync(join(tmpdir(), 'sightkick-site-'));

  cpSync(join(ROOT, 'dist-web'), dir, { recursive: true });

  const publish = (newTitle: string) => {
    const indexPath = join(dir, 'index.html');

    writeFileSync(
      indexPath,
      readFileSync(indexPath, 'utf8').replace(
        /<title>.*<\/title>/,
        `<title>${newTitle}</title>`,
      ),
    );
    writeServiceWorker(
      dir,
      readFileSync(join(ROOT, 'src/web/service-worker.js'), 'utf8'),
    );
  };

  publish(title);

  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost');
    const file = pathname.slice(SUB_PATH.length) || 'index.html';

    try {
      const body = readFileSync(join(dir, file));

      response.writeHead(200, {
        'content-type': CONTENT_TYPES[extname(file)],
        // As GitHub Pages does, so a stale file could be stored by mistake.
        'cache-control': 'max-age=600',
      });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(0, 'localhost', resolve);
  });

  return {
    url: `http://localhost:${
      (server.address() as AddressInfo).port
    }${SUB_PATH}`,
    publish,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => {
        server.close(resolve);
      });
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
