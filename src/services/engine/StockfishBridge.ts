import { NativeModules, NativeEventEmitter } from 'react-native';
import { ENGINE_RESTARTED } from './EngineAnalyzer';

type LineHandler = (line: string) => void;

const StockfishModule = NativeModules.StockfishChessEngine;

class StockfishBridge {
  private emitter: NativeEventEmitter | null = null;
  private subscriptions: { remove: () => void }[] = [];
  // Latest handler wins. A single slot let one screen unmounting (or a review finishing)
  // clear the handler a still-mounted board depended on, silencing the engine for good.
  private handlers: LineHandler[] = [];
  private ready = false;
  private readyPromise: Promise<void> | null = null;
  private readyResolve: (() => void) | null = null;
  private readyReject: ((error: Error) => void) | null = null;
  private restarting = false;
  // A replacement engine starts from defaults, so it is told these again
  private options = new Map<string, string>();
  private buffer = '';
  // Android can rebuild the activity, and the new screen mounts before the old one unmounts
  private users = 0;

  start(): Promise<void> {
    this.users++;
    if (this.readyPromise) return this.readyPromise;

    console.log('[SF] Starting engine...');
    if (!StockfishModule) {
      console.error('[SF] Native module StockfishChessEngine not found');
      return Promise.reject(new Error('StockfishChessEngine native module not found'));
    }

    this.buffer = '';
    this.emitter = new NativeEventEmitter(StockfishModule);

    // Never rejects on a timeout: a phone busy with startup can answer well late, and a
    // rejection left the engine unavailable until the app was restarted
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });

    this.subscriptions = [
      this.emitter.addListener('stockfish-output', this.onFragment),
      this.emitter.addListener('stockfish-exit', this.onExit),
    ];

    this.options.set('Use NNUE', 'setoption name Use NNUE value false');
    this.launch();

    return this.readyPromise;
  }

  private launch(): void {
    StockfishModule.mainLoop().catch((error: Error) => this.readyReject?.(error));
    this.sendCommand('uci');
    this.options.forEach(command => this.sendCommand(command));
    this.sendCommand('isready');
  }

  // The engine is its own process, which Android may kill without touching the app
  private onExit = (): void => {
    if (!this.ready) {
      // Died while starting, so another try would most likely go the same way
      console.error('[SF] Engine stopped before it was ready');
      this.readyReject?.(new Error('Engine stopped before it was ready'));
      return;
    }
    console.warn('[SF] Engine stopped, restarting it');
    this.ready = false;
    this.restarting = true;
    this.buffer = '';
    this.launch();
  };

  sendCommand(cmd: string): void {
    const option = /^setoption name (.+?) value /.exec(cmd);
    if (option) this.options.set(option[1], cmd);
    StockfishModule?.sendCommand(cmd);
  }

  /** Routes engine output to `handler` until the returned release is called. */
  pushOutputHandler(handler: LineHandler): () => void {
    this.handlers.push(handler);
    return () => {
      this.handlers = this.handlers.filter(h => h !== handler);
    };
  }

  get isReady(): boolean {
    return this.ready;
  }

  stop(): void {
    this.users = Math.max(0, this.users - 1);
    if (this.users > 0) return;
    this.subscriptions.forEach(subscription => subscription.remove());
    this.subscriptions = [];
    this.emitter = null;
    if (StockfishModule) {
      try {
        StockfishModule.shutdownStockfish();
      } catch (e) {
        console.warn('[SF] Shutdown error:', e);
      }
    }
    this.ready = false;
    this.readyPromise = null;
    this.readyResolve = null;
    this.readyReject = null;
    this.restarting = false;
    this.options.clear();
    this.handlers = [];
    this.buffer = '';
  }

  private onFragment = (raw: any): void => {
    const text = typeof raw === 'string' ? raw : String(raw);
    // Append \n so each native event flushes its content from the buffer.
    // Without this, lines like uciok/readyok that arrive without a trailing
    // newline get stuck and concatenate with the next event's data.
    this.buffer += text + '\n';
    const parts = this.buffer.split('\n');
    this.buffer = parts.pop() || '';
    for (const part of parts) {
      const line = part.trim();
      if (line) this.processLine(line);
    }
  };

  private processLine(line: string): void {
    if (!this.ready) {
      if (line === 'readyok') {
        console.log('[SF] Engine ready (classical eval, NNUE disabled)');
        this.ready = true;
        this.readyResolve?.();
        this.readyResolve = null;
        if (this.restarting) {
          this.restarting = false;
          this.toHandler(ENGINE_RESTARTED);
        }
      }
      return;
    }

    this.toHandler(line);
  }

  private toHandler(line: string): void {
    this.handlers[this.handlers.length - 1]?.(line);
  }
}

export const stockfishBridge = new StockfishBridge();
