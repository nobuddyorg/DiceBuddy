import { describe, expect, it, vi } from 'vitest';

import { SmartDiceStore } from './store';
import type {
  BluetoothDeviceLike,
  SmartDieInfo,
  SmartDieListener,
  SmartDieVendor,
} from './vendor';

/** A vendor whose dice connect as told, and whose listener the test holds to play the die's part. */
function fakeVendor(connect: () => Promise<SmartDieInfo>) {
  const listeners: SmartDieListener[] = [];
  const disconnect = vi.fn();
  const vendor: SmartDieVendor = {
    id: 'fake',
    name: 'Fake',
    filters: [{ services: ['abc'] }],
    optionalServices: ['def'],
    matches: () => true,
    adapter: (_device, listener) => {
      listeners.push(listener);
      return { connect, disconnect };
    },
  };
  return { vendor, listeners, disconnect };
}

const device = (id = 'dev-1', name?: string) =>
  ({ id, name }) as unknown as BluetoothDeviceLike;

const bluetooth = (found: BluetoothDeviceLike | Error) => ({
  requestDevice: vi.fn(() =>
    found instanceof Error ? Promise.reject(found) : Promise.resolve(found),
  ),
});

const d6: SmartDieInfo = {
  name: 'Red',
  values: [1, 2, 3, 4, 5, 6],
  battery: { level: 80, charging: false },
};

describe('SmartDiceStore', () => {
  it('asks the chooser for every vendor and lists the connected die', async () => {
    const { vendor } = fakeVendor(() => Promise.resolve(d6));
    const store = new SmartDiceStore([vendor]);
    const changed = vi.fn();
    store.subscribe(changed);
    const ble = bluetooth(device());
    expect(await store.connect(ble)).toBe('connected');
    expect(ble.requestDevice).toHaveBeenCalledWith({
      filters: [{ services: ['abc'] }],
      optionalServices: ['def'],
    });
    expect(store.snapshot()).toEqual([
      {
        id: 'dev-1',
        name: 'Red',
        vendor: 'Fake',
        values: [1, 2, 3, 4, 5, 6],
        battery: { level: 80, charging: false },
        status: 'connected',
      },
    ]);
    expect(changed).toHaveBeenCalled();
  });

  it('tells a closed chooser from a failure', async () => {
    const { vendor } = fakeVendor(() => Promise.resolve(d6));
    const store = new SmartDiceStore([vendor]);
    const cancelled = Object.assign(new Error('cancelled'), {
      name: 'NotFoundError',
    });
    expect(await store.connect(bluetooth(cancelled))).toBe('cancelled');
    expect(await store.connect(bluetooth(new Error('no')))).toBe('failed');
    expect(store.snapshot()).toEqual([]);
  });

  it('marks a die that does not answer as disconnected', async () => {
    const { vendor, disconnect } = fakeVendor(() =>
      Promise.reject(new Error('timeout')),
    );
    const store = new SmartDiceStore([vendor]);
    expect(await store.connect(bluetooth(device('x', 'Pixel')))).toBe('failed');
    expect(store.snapshot()).toMatchObject([
      { name: 'Pixel', status: 'disconnected' },
    ]);
    expect(disconnect).toHaveBeenCalled();
    expect(await store.reconnect('unknown')).toBe('failed');
  });

  it('passes rolls and battery readings on', async () => {
    const { vendor, listeners } = fakeVendor(() => Promise.resolve({}));
    const store = new SmartDiceStore([vendor]);
    await store.connect(bluetooth(device()));
    const rolled = vi.fn();
    const stop = store.onRoll(rolled);
    listeners[0].roll(4);
    expect(rolled).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'dev-1', name: 'Fake' }),
      4,
    );
    listeners[0].battery({ level: 12, charging: true });
    expect(store.snapshot()[0].battery).toEqual({ level: 12, charging: true });
    stop();
    listeners[0].roll(2);
    expect(rolled).toHaveBeenCalledTimes(1);
  });

  it('connects a die picked again instead of listing it twice', async () => {
    const connect = vi.fn(() => Promise.resolve(d6));
    const { vendor } = fakeVendor(connect);
    const store = new SmartDiceStore([vendor]);
    await store.connect(bluetooth(device()));
    await store.connect(bluetooth(device()));
    expect(store.snapshot()).toHaveLength(1);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('tries to get a lost die back, then waits for Reconnect', async () => {
    let answer = true;
    const { vendor, listeners } = fakeVendor(() =>
      answer ? Promise.resolve(d6) : Promise.reject(new Error('gone')),
    );
    const waits: number[] = [];
    const store = new SmartDiceStore([vendor], (ms) => {
      waits.push(ms);
      return Promise.resolve();
    });
    await store.connect(bluetooth(device()));
    answer = false;
    listeners[0].disconnected();
    expect(store.snapshot()[0].status).toBe('reconnecting');
    await vi.waitFor(() =>
      expect(store.snapshot()[0].status).toBe('disconnected'),
    );
    expect(waits).toEqual([1_000, 2_000, 4_000]);
    answer = true;
    expect(await store.reconnect('dev-1')).toBe('connected');
    listeners[0].disconnected();
    await vi.waitFor(() =>
      expect(store.snapshot()[0].status).toBe('connected'),
    );
  });

  it('stops trying for a die disconnected meanwhile', async () => {
    const { vendor, listeners } = fakeVendor(() => Promise.resolve(d6));
    let release = () => {};
    const store = new SmartDiceStore(
      [vendor],
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    await store.connect(bluetooth(device()));
    listeners[0].disconnected();
    store.disconnect('dev-1');
    release();
    await Promise.resolve();
    expect(store.snapshot()).toEqual([]);
  });

  it('disconnects everything at once', async () => {
    const { vendor, disconnect } = fakeVendor(() => Promise.resolve(d6));
    const store = new SmartDiceStore([vendor]);
    await store.connect(bluetooth(device('a')));
    await store.connect(bluetooth(device('b')));
    store.disconnectAll();
    expect(store.snapshot()).toEqual([]);
    expect(disconnect).toHaveBeenCalledTimes(2);
  });
});
