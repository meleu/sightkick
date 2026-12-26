import path from 'path';
import fs from 'fs';
import { unpackSng } from '../../sng';
import { appState } from '../AppState';
import { isUnderDirectory } from '../util';

type Props = {
  url: string;
  md5: string;
  name: string;
  artist: string;
  charter: string;
};

/** Keeps a download apart from what is left of a deleted song's folder. */
function unusedDir(dir: string): string {
  let candidate = dir;

  for (let n = 2; fs.existsSync(candidate); n += 1) {
    candidate = `${dir} (${n})`;
  }

  return candidate;
}

export async function downloadSong(
  event: Electron.IpcMainEvent,
  { url, md5, name, artist, charter }: Props,
) {
  try {
    const { catalog } = appState;
    const { library } = catalog;

    if (!library) {
      event.reply('download-song', {
        success: false,
        md5,
        error: 'No folder selected',
      });

      return;
    }

    const folderName = `${artist} - ${name} (${charter})`.replace(
      /[\\/:*?"<>|]/g,
      '',
    );
    const songDir = path.join(library, folderName);

    if (!catalog.canDownload(md5, songDir)) {
      event.reply('download-song', {
        success: false,
        md5,
        alreadyExists: true,
      });

      return;
    }

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Download failed: ${response.status}`);
    }

    const files = await unpackSng(new Uint8Array(await response.arrayBuffer()));
    const outputDir = unusedDir(songDir);

    fs.mkdirSync(outputDir, { recursive: true });

    for (const file of files) {
      const dest = path.join(outputDir, file.name);

      if (!isUnderDirectory(dest, outputDir)) {
        throw new Error(`Unsafe file path in archive: ${file.name}`);
      }

      fs.writeFileSync(dest, file.data);
    }

    event.reply('download-song', {
      success: true,
      md5,
      song: catalog.addDownload(md5, outputDir),
    });
  } catch (err) {
    event.reply('download-song', {
      success: false,
      md5,
      error: String(err),
    });
  }
}
