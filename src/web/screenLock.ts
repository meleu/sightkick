/**
 * Keeps the screen on through the browser's wake lock. The browser drops the
 * lock whenever the app is hidden, so it is taken again when the app is shown.
 */
export class ScreenLock {
  private wanted = false;
  private held: WakeLockSentinel | undefined;

  constructor() {
    document.addEventListener('visibilitychange', () => this.take());
  }

  async keepOn(): Promise<void> {
    this.wanted = true;
    await this.take();
  }

  async letSleep(): Promise<void> {
    this.wanted = false;
    await this.held?.release();
  }

  private async take(): Promise<void> {
    if (!this.wanted || this.held || document.visibilityState !== 'visible') {
      return;
    }

    let lock: WakeLockSentinel | undefined;

    try {
      // Missing outside a secure context and in some browsers.
      lock = await navigator.wakeLock?.request('screen');
    } catch {
      // Refused, such as when the battery is low. A Song plays without it.
    }

    if (!lock) {
      return;
    }

    // The Song may have been closed, or opened again, while the browser answered.
    if (!this.wanted || this.held) {
      await lock.release();

      return;
    }

    this.held = lock;
    lock.addEventListener('release', () => {
      this.held = undefined;
    });
  }
}
