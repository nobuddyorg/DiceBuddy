import { describe, expect, it, vi } from 'vitest';

import { createToastBus } from './toasts';

describe('toast bus', () => {
  it('shows the latest toast only and tells its listeners', () => {
    const bus = createToastBus();
    const listener = vi.fn();
    const unsubscribe = bus.subscribe(listener);
    const first = bus.show('one');
    const second = bus.show('two');
    expect(second).not.toBe(first);
    expect(bus.current()?.message).toBe('two');
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    bus.dismiss();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(bus.current()).toBeUndefined();
  });

  it('dismisses by id only the toast with that id', () => {
    const bus = createToastBus();
    const old = bus.show('old');
    bus.show('new');
    bus.dismiss(old);
    expect(bus.current()?.message).toBe('new');
    bus.dismiss(old + 1);
    expect(bus.current()).toBeUndefined();
    bus.dismiss();
    expect(bus.current()).toBeUndefined();
  });

  it('undoes once', () => {
    const bus = createToastBus();
    const undo = vi.fn();
    bus.show('deleted', undo);
    expect(bus.undo()).toBe(true);
    expect(bus.undo()).toBe(false);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(bus.current()).toBeUndefined();
  });

  it('swallows an undo that fails, as the storage banner reports it', async () => {
    const bus = createToastBus();
    const failing = vi.fn(() => Promise.reject(new Error('quota')));
    bus.show('deleted', failing);
    expect(bus.undo()).toBe(true);
    await Promise.resolve();
    expect(failing).toHaveBeenCalledTimes(1);
  });

  it('has nothing to undo for a plain note', () => {
    const bus = createToastBus();
    bus.show('copied');
    expect(bus.undo()).toBe(false);
    expect(bus.current()?.message).toBe('copied');
  });
});

describe('toast bus listeners and failing undos', () => {
  it('tells its listeners when a toast is dismissed or undone', () => {
    const bus = createToastBus();
    const listener = vi.fn();
    bus.subscribe(listener);
    bus.show('one');
    bus.dismiss();
    expect(listener).toHaveBeenCalledTimes(2);
    bus.show('two', () => undefined);
    bus.undo();
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it('catches the promise a failing undo returns, at once', async () => {
    const bus = createToastBus();
    const rejected = Promise.reject(new Error('quota'));
    const caught = vi.spyOn(rejected, 'catch');
    bus.show('deleted', () => rejected);
    bus.undo();
    expect(caught).toHaveBeenCalledTimes(1);
    await rejected.catch(() => undefined);
  });
});
