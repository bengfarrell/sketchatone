/**
 * Keyboard Listener for Server-Side Input
 *
 * System-level keyboard listener that works with systemd services.
 * Uses node-global-key-listener for global keyboard capture on Linux/macOS/Windows.
 * Requires root/sudo permissions or accessibility permissions on macOS.
 *
 * Emits raw normalized key characters; the server maps `key:<char>` to buttons.
 */

export interface KeyboardListenerOptions {
  enabled: boolean;
  onKeyPress: (key: string) => void;
  onKeyRelease: (key: string) => void;
}

export class KeyboardListener {
  private enabled: boolean;
  private onKeyPress: (key: string) => void;
  private onKeyRelease: (key: string) => void;
  private listener: import('@futpib/node-global-key-listener').GlobalKeyboardListener | null = null;
  private starting: Promise<boolean> | null = null;
  private generation = 0;
  private startError = '';

  constructor(options: KeyboardListenerOptions) {
    this.enabled = options.enabled;
    this.onKeyPress = options.onKeyPress;
    this.onKeyRelease = options.onKeyRelease;
  }

  start(): Promise<boolean> {
    if (!this.enabled) return Promise.resolve(false);
    if (this.starting) return this.starting;
    if (this.listener) return Promise.resolve(true);
    const generation = this.generation;
    this.startError = '';
    this.starting = (async () => {
      try {
        const { GlobalKeyboardListener } = await import('@futpib/node-global-key-listener');
        if (generation !== this.generation || !this.enabled) return false;
        const listener = new GlobalKeyboardListener();
        this.listener = listener;
        console.log('[Keyboard] Starting global keyboard listener');
        console.log('[Keyboard] Note: May require root/sudo or accessibility permissions');
        await listener.addListener(e => {
          if (!e.name || this.listener !== listener || generation !== this.generation) return;
          const key = this.normalizeKeyName(e.name);
          if (!key) return;
          if (e.state === 'DOWN') this.onKeyPress(key);
          else if (e.state === 'UP') this.onKeyRelease(key);
        });
        return generation === this.generation;
      } catch (error) {
        if (generation === this.generation) {
          this.startError = error instanceof Error ? error.message : String(error);
          console.error(`[Keyboard] ERROR: ${this.startError}`);
          try {
            this.stop();
          } catch (cleanupError) {
            this.startError += ` Cleanup failed: ${String(cleanupError)}`;
            console.error(`[Keyboard] ${this.startError}`);
          }
        }
        return false;
      } finally {
        if (generation === this.generation) this.starting = null;
      }
    })();
    return this.starting;
  }

  stop(): void {
    this.generation++;
    this.starting = null;
    const listener = this.listener;
    listener?.kill();
    this.listener = null;
  }

  async rescan(onReset: () => void): Promise<string> {
    if (!this.enabled) return 'Keyboard input is disabled.';
    this.stop();
    onReset();
    if (!await this.start()) throw new Error(this.startError || 'Keyboard listener failed to restart.');
    return 'Global keyboard listener restarted.';
  }

  /**
   * Normalize a raw key name from the global listener into a compact character
   * or short symbolic name. Returns an empty string if the key should be ignored.
   */
  private normalizeKeyName(keyName: string): string {
    if (!keyName) return '';
    const normalized = keyName.toLowerCase();

    if (normalized.startsWith('numpad_')) return normalized.slice(7);
    if (normalized.startsWith('kp_')) return normalized.slice(3);

    return normalized;
  }

  updateConfig(enabled: boolean): void {
    const wasEnabled = this.enabled;
    this.enabled = enabled;

    if (!wasEnabled && enabled) {
      this.start();
    } else if (wasEnabled && !enabled) {
      this.stop();
    }
  }
}
