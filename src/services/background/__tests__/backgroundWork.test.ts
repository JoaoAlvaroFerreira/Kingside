const native = { start: jest.fn(), update: jest.fn(), finished: jest.fn() };
let onChange: (state: string) => void = () => {};
const appState = {
  currentState: 'active',
  addEventListener: (_event: string, listener: typeof onChange) => {
    onChange = listener;
    return { remove: () => { onChange = () => {}; } };
  },
};
const showAlert = jest.fn();
const alert = { alert: showAlert };
let headlessTask: () => (data: unknown) => Promise<void>;

jest.mock('react-native', () => ({
  Alert: alert,
  AppRegistry: {
    registerHeadlessTask: (_key: string, provider: typeof headlessTask) => { headlessTask = provider; },
  },
  AppState: appState,
  NativeModules: { BackgroundWork: native },
  PermissionsAndroid: {
    PERMISSIONS: { POST_NOTIFICATIONS: 'post' },
    request: jest.fn().mockResolvedValue('granted'),
  },
  Platform: { OS: 'android', Version: 36 },
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runInBackground, reportBackgroundProgress } = require('../backgroundWork');

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(r => { resolve = r; });
  return { promise, resolve };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

describe('runInBackground', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    appState.currentState = 'active';
  });

  it('keeps the headless task running until the last piece of work ends', async () => {
    const first = deferred();
    const second = deferred();
    const a = runInBackground('A', () => first.promise);
    const b = runInBackground('B', () => second.promise);
    await settle();

    let taskDone = false;
    headlessTask()({}).then(() => { taskDone = true; });

    first.resolve();
    await a;
    await settle();
    expect(taskDone).toBe(false);

    second.resolve();
    await b;
    await settle();
    expect(taskDone).toBe(true);
    expect(native.start.mock.calls).toEqual([['A'], ['B']]);
  });

  it('ends a task that starts after the work is already over', async () => {
    await runInBackground('A', async () => {});
    await expect(headlessTask()({})).resolves.toBeUndefined();
  });

  it('announces the end only when the app is not on screen', async () => {
    await runInBackground('Seen', async () => {});
    expect(native.finished).not.toHaveBeenCalled();

    appState.currentState = 'background';
    await expect(runInBackground('Missed', async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(native.finished).toHaveBeenCalledWith('Missed', "Didn't finish. Tap to open Chessfolio.");

    await runInBackground('Next', async () => {});
    expect(native.finished).toHaveBeenLastCalledWith('Next', 'Finished. Tap to open Chessfolio.');
  });

  it('holds an alert raised while hidden until the app is back', () => {
    appState.currentState = 'background';
    alert.alert('Build Failed');
    expect(showAlert).not.toHaveBeenCalled();

    onChange('active');
    onChange('active');
    expect(showAlert.mock.calls).toEqual([['Build Failed']]);
  });

  it('reports a percentage, and drops updates that come too fast', async () => {
    await runInBackground('A', async () => {
      reportBackgroundProgress('Reading', 1, 4);
      reportBackgroundProgress('Reading', 2, 4);
    });
    reportBackgroundProgress('After', 1, 1);
    expect(native.update.mock.calls).toEqual([['Reading', 25]]);
  });
});
