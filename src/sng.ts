import { SngStream } from '@eliwhite/parse-sng';

export interface SngFile {
  /** As the archive gives it, so check it before using it as a path. */
  name: string;
  data: Uint8Array<ArrayBuffer>;
}

async function readAll(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let result = await reader.read();

  while (!result.done) {
    chunks.push(result.value);
    result = await reader.read();
  }

  const merged = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let offset = 0;

  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  return merged;
}

/**
 * Unpacks a `.sng` file into its files, with a `song.ini` made from its
 * metadata. Files come in archive order and may share a name, in which case the
 * caller must let the later one win.
 */
export async function unpackSng(archive: Uint8Array): Promise<SngFile[]> {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(archive);
      controller.close();
    },
  });
  const sngStream = new SngStream(stream, { generateSongIni: true });
  const files: SngFile[] = [];

  await new Promise<void>((resolve, reject) => {
    sngStream.on('error', reject);
    sngStream.on(
      'file',
      async (
        name: string,
        fileStream: ReadableStream<Uint8Array>,
        nextFile: (() => void) | null,
      ) => {
        files.push({ name, data: await readAll(fileStream) });

        if (nextFile) {
          nextFile();
        } else {
          resolve();
        }
      },
    );
    sngStream.start();
  });

  return files;
}
