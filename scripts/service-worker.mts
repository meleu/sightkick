import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { Plugin } from 'vite';

const FILE_NAME = 'service-worker.js';

/**
 * Writes the service worker for the built app in `appDir`. It lists every file
 * there, and its version changes whenever one of them does.
 */
export function writeServiceWorker(appDir: string, source: string) {
  const files = readdirSync(appDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => statSync(join(appDir, file)).isFile())
    .map((file) => file.split(sep).join('/'))
    .filter((file) => file !== FILE_NAME)
    .sort();
  const hash = createHash('sha256').update(source);

  files.forEach((file) => {
    hash.update(file).update(readFileSync(join(appDir, file)));
  });

  const version = hash.digest('hex').slice(0, 16);

  writeFileSync(
    join(appDir, FILE_NAME),
    `const APP_VERSION = ${JSON.stringify(version)};
const APP_FILES = ${JSON.stringify(files)};
${source}`,
  );
}

/** Adds the service worker at `sourcePath` to the build. */
export function serviceWorker(sourcePath: string): Plugin {
  return {
    name: 'sightkick:service-worker',
    apply: 'build',
    // After every file is written, including the ones copied from `public`.
    writeBundle({ dir }) {
      writeServiceWorker(dir!, readFileSync(sourcePath, 'utf8'));
    },
  };
}
