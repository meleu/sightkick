function uint64(value: number): Buffer {
  const bytes = Buffer.alloc(8);

  bytes.writeBigUInt64LE(BigInt(value));

  return bytes;
}

function int32(value: number): Buffer {
  const bytes = Buffer.alloc(4);

  bytes.writeInt32LE(value);

  return bytes;
}

function withLength(section: Buffer): Buffer {
  return Buffer.concat([uint64(section.length), section]);
}

/** Packs files the way Enchor's `.sng` files are packed. */
export function makeSng(
  metadata: Record<string, string>,
  files: Record<string, Buffer>,
): Buffer {
  const xorMask = Buffer.from(Array.from({ length: 16 }, (_, i) => i * 7 + 3));
  const names = Object.keys(files);
  const contents = Object.values(files);
  const pairs = Object.entries(metadata).flatMap(([key, value]) =>
    [key, value].flatMap((text) => [
      int32(Buffer.byteLength(text)),
      Buffer.from(text),
    ]),
  );
  const metadataSection = Buffer.concat([
    uint64(Object.keys(metadata).length),
    ...pairs,
  ]);
  const fileSection = (dataStart: number) => {
    let start = dataStart;
    const entries = names.map((name, i) => {
      const entry = Buffer.concat([
        Buffer.from([name.length]),
        Buffer.from(name),
        uint64(contents[i].length),
        uint64(start),
      ]);

      start += contents[i].length;

      return entry;
    });

    return Buffer.concat([uint64(names.length), ...entries]);
  };
  const head = Buffer.concat([
    Buffer.from('SNGPKG'),
    int32(1),
    xorMask,
    withLength(metadataSection),
  ]);
  const dataStart = head.length + 8 + fileSection(0).length + 8;
  const data = Buffer.concat(
    contents.map((content) =>
      content.map((byte, i) => byte ^ xorMask[i % 16] ^ (i & 255)),
    ),
  );

  return Buffer.concat([
    head,
    withLength(fileSection(dataStart)),
    withLength(data),
  ]);
}
