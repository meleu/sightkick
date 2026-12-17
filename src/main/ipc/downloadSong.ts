import { SngStream } from '@eliwhite/parse-sng';
import path from 'path';
import fs from 'fs';
import { appState } from '../AppState';
import { isUnderDirectory } from '../util';

type Props = {
  url: string;
  md5: string;
  name: string;
  artist: string;
  charter: string;
};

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
    const outputDir = path.join(library, folderName);

    if (!catalog.canDownload(md5, outputDir)) {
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

    const arrayBuffer = await response.arrayBuffer();
    const uint8 = new Uint8Array(arrayBuffer);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(uint8);
        controller.close();
      },
    });
    const sngStream = new SngStream(stream, { generateSongIni: true });
    const files: { name: string; data: Buffer }[] = [];

    await new Promise<void>((resolve, reject) => {
      sngStream.on('error', reject);
      sngStream.on(
        'file',
        async (
          fileName: string,
          fileStream: ReadableStream<Uint8Array>,
          nextFile: (() => void) | null,
        ) => {
          const reader = fileStream.getReader();
          const chunks: Uint8Array[] = [];
          let result = await reader.read();

          while (!result.done) {
            chunks.push(result.value);
            result = await reader.read();
          }

          const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
          const merged = Buffer.alloc(totalLen);
          let offset = 0;

          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.length;
          }

          files.push({ name: fileName, data: merged });

          if (nextFile) {
            nextFile();
          } else {
            resolve();
          }
        },
      );
      sngStream.start();
    });

    fs.mkdirSync(outputDir, { recursive: true });

    for (const file of files) {
      const dest = path.join(outputDir, file.name);

      if (!isUnderDirectory(dest, outputDir)) {
        throw new Error(`Unsafe file path in archive: ${file.name}`);
      }

      fs.writeFileSync(dest, new Uint8Array(file.data));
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
