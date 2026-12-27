/**
 * Has the browser keep a copy of the app for opening it with no internet, and
 * look for a new version. See `service-worker.js` for when a new one is used.
 */
export async function keepForOffline(): Promise<void> {
  try {
    // Missing outside a secure context and in some private windows.
    const registration = await navigator.serviceWorker?.register(
      './service-worker.js',
    );

    // Opening the app looks for a new version, but fails with no internet.
    window.addEventListener('online', () => {
      registration?.update().catch(() => {});
    });
  } catch {
    // The app works without it, as long as there is a connection.
  }
}
