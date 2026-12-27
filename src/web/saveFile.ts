/** Long enough for the browser to have read the file. */
const RELEASE_AFTER_MS = 60_000;

/** Has the browser download `content` as a file. */
export function saveFile(name: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');

  link.href = url;
  link.download = name;
  link.click();

  setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS);
}
