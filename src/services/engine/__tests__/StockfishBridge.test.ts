// Mock react-native before importing StockfishBridge
const mockSendCommand = jest.fn();
const mockMainLoop = jest.fn().mockResolvedValue(undefined);
const mockShutdownStockfish = jest.fn();
const mockAddListener = jest.fn();
const mockRemove = jest.fn();

jest.mock('react-native', () => ({
  NativeModules: {
    StockfishChessEngine: {
      mainLoop: mockMainLoop,
      sendCommand: mockSendCommand,
      shutdownStockfish: mockShutdownStockfish,
    },
  },
  NativeEventEmitter: jest.fn().mockImplementation(() => ({
    addListener: mockAddListener.mockReturnValue({ remove: mockRemove }),
  })),
}));

// Import after mock is set up
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { stockfishBridge } = require('../StockfishBridge');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ENGINE_RESTARTED } = require('../EngineAnalyzer');

// Get the listener callback registered by the bridge
function getOutputListener(): ((text: string) => void) {
  const [, callback] = mockAddListener.mock.calls[0];
  return callback;
}

function getExitListener(): () => void {
  return mockAddListener.mock.calls.find(([event]) => event === 'stockfish-exit')![1];
}

beforeEach(() => {
  jest.clearAllMocks();
  // Reset bridge state by calling stop then clearing
  stockfishBridge.stop();
});

describe('StockfishBridge', () => {
  describe('initialization', () => {
    it('sends uci, setoption Use NNUE false, isready on start', async () => {
      const p = stockfishBridge.start();
      // Simulate readyok
      const listener = getOutputListener();
      listener('readyok\n');
      await p;

      const calls = mockSendCommand.mock.calls.map(([c]: [string]) => c);
      expect(calls).toContain('uci');
      expect(calls).toContain('setoption name Use NNUE value false');
      expect(calls).toContain('isready');
    });

    it('sets isReady to true after readyok', async () => {
      expect(stockfishBridge.isReady).toBe(false);
      const p = stockfishBridge.start();
      const listener = getOutputListener();
      listener('readyok\n');
      await p;
      expect(stockfishBridge.isReady).toBe(true);
    });

    it('returns same promise if called twice', () => {
      const p1 = stockfishBridge.start();
      const p2 = stockfishBridge.start();
      expect(p1).toBe(p2);
      // resolve to clean up
      const listener = getOutputListener();
      listener('readyok\n');
      stockfishBridge.stop();
    });
  });

  describe('line buffering', () => {
    async function startBridge() {
      const p = stockfishBridge.start();
      const listener = getOutputListener();
      listener('readyok\n');
      await p;
      return listener;
    }

    it('processes complete lines ending with newline', async () => {
      const listener = await startBridge();
      const handler = jest.fn();
      stockfishBridge.pushOutputHandler(handler);
      listener('info depth 5 score cp 20\n');
      expect(handler).toHaveBeenCalledWith('info depth 5 score cp 20');
    });

    it('handles events without trailing newline (appends newline)', async () => {
      const listener = await startBridge();
      const handler = jest.fn();
      stockfishBridge.pushOutputHandler(handler);
      // No trailing newline — bridge should append one and flush
      listener('bestmove e2e4');
      expect(handler).toHaveBeenCalledWith('bestmove e2e4');
    });

    it('handles multiple lines in single event', async () => {
      const listener = await startBridge();
      const handler = jest.fn();
      stockfishBridge.pushOutputHandler(handler);
      listener('info depth 1 score cp 10\ninfo depth 2 score cp 15\n');
      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('skips empty lines', async () => {
      const listener = await startBridge();
      const handler = jest.fn();
      stockfishBridge.pushOutputHandler(handler);
      listener('\n\n\n');
      expect(handler).not.toHaveBeenCalled();
    });

    it('trims whitespace from lines', async () => {
      const listener = await startBridge();
      const handler = jest.fn();
      stockfishBridge.pushOutputHandler(handler);
      listener('  bestmove e2e4  \n');
      expect(handler).toHaveBeenCalledWith('bestmove e2e4');
    });
  });

  describe('output routing', () => {
    it('does not route lines before readyok', () => {
      const handler = jest.fn();
      stockfishBridge.start();
      const listener = getOutputListener();
      stockfishBridge.pushOutputHandler(handler);
      listener('info depth 5\n'); // before readyok
      expect(handler).not.toHaveBeenCalled();
    });

    it('routes lines to outputHandler after ready', async () => {
      const p = stockfishBridge.start();
      const listener = getOutputListener();
      listener('readyok\n');
      await p;

      const handler = jest.fn();
      stockfishBridge.pushOutputHandler(handler);
      listener('info depth 1 score cp 20\n');
      expect(handler).toHaveBeenCalledWith('info depth 1 score cp 20');
    });

    it('handles having no output handler without throwing', async () => {
      const p = stockfishBridge.start();
      const listener = getOutputListener();
      listener('readyok\n');
      await p;
      expect(() => listener('bestmove e2e4\n')).not.toThrow();
    });

    it('releasing the newest handler hands output back to the previous one', async () => {
      const p = stockfishBridge.start();
      const listener = getOutputListener();
      listener('readyok\n');
      await p;

      const board = jest.fn();
      const review = jest.fn();
      stockfishBridge.pushOutputHandler(board);
      const release = stockfishBridge.pushOutputHandler(review);
      listener('info depth 1\n');
      release();
      listener('info depth 2\n');

      expect(review).toHaveBeenCalledTimes(1);
      expect(board).toHaveBeenCalledTimes(1);
      expect(board).toHaveBeenCalledWith('info depth 2');
    });

    it('releasing an older handler leaves the newest in charge', async () => {
      const p = stockfishBridge.start();
      const listener = getOutputListener();
      listener('readyok\n');
      await p;

      const older = jest.fn();
      const newer = jest.fn();
      const releaseOlder = stockfishBridge.pushOutputHandler(older);
      stockfishBridge.pushOutputHandler(newer);
      releaseOlder();
      listener('info depth 1\n');

      expect(newer).toHaveBeenCalledTimes(1);
    });
  });

  describe('engine process dying', () => {
    async function startBridge() {
      const p = stockfishBridge.start();
      getOutputListener()('readyok\n');
      await p;
      return getOutputListener();
    }

    it('starts a new one, repeats the options and tells the handler', async () => {
      const listener = await startBridge();
      stockfishBridge.sendCommand('setoption name Threads value 1');
      stockfishBridge.sendCommand('setoption name Threads value 4');
      const handler = jest.fn();
      stockfishBridge.pushOutputHandler(handler);
      mockSendCommand.mockClear();

      getExitListener()();

      expect(mockMainLoop).toHaveBeenCalledTimes(2);
      expect(mockSendCommand.mock.calls.map(([c]: [string]) => c)).toEqual([
        'uci',
        'setoption name Use NNUE value false',
        'setoption name Threads value 4',
        'isready',
      ]);
      expect(handler).not.toHaveBeenCalled();

      listener('readyok\n');
      expect(handler.mock.calls).toEqual([[ENGINE_RESTARTED]]);
    });

    it('gives up when it dies before it was ever ready', async () => {
      const error = jest.spyOn(console, 'error').mockImplementation();
      const p = stockfishBridge.start();
      getExitListener()();
      await expect(p).rejects.toThrow('before it was ready');
      expect(mockMainLoop).toHaveBeenCalledTimes(1);
      error.mockRestore();
    });

    it('rejects when the program cannot be started', async () => {
      mockMainLoop.mockRejectedValueOnce(new Error('no such file'));
      await expect(stockfishBridge.start()).rejects.toThrow('no such file');
    });
  });

  describe('cleanup', () => {
    it('keeps running for a new screen when the one it replaced stops it', async () => {
      const p = stockfishBridge.start();
      getOutputListener()('readyok\n');
      await p;
      await stockfishBridge.start();
      mockShutdownStockfish.mockClear();

      stockfishBridge.stop();
      expect(stockfishBridge.isReady).toBe(true);
      expect(mockShutdownStockfish).not.toHaveBeenCalled();

      stockfishBridge.stop();
      expect(mockShutdownStockfish).toHaveBeenCalledTimes(1);
    });

    it('stop removes event subscription', async () => {
      const p = stockfishBridge.start();
      const listener = getOutputListener();
      listener('readyok\n');
      await p;
      stockfishBridge.stop();
      expect(mockRemove).toHaveBeenCalled();
    });

    it('stop calls shutdownStockfish', async () => {
      const p = stockfishBridge.start();
      const listener = getOutputListener();
      listener('readyok\n');
      await p;
      stockfishBridge.stop();
      expect(mockShutdownStockfish).toHaveBeenCalled();
    });

    it('stop resets ready state', async () => {
      const p = stockfishBridge.start();
      const listener = getOutputListener();
      listener('readyok\n');
      await p;
      expect(stockfishBridge.isReady).toBe(true);
      stockfishBridge.stop();
      expect(stockfishBridge.isReady).toBe(false);
    });
  });
});
