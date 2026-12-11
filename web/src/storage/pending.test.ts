import { describe, expect, it } from 'vitest';

import { pendingWrites } from './pending';

/** A write the test finishes by hand. */
function write() {
  let finish!: () => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<void>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  return { promise, finish, fail };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('pending writes', () => {
  it('counts each write until it settles, either way', async () => {
    const pending = pendingWrites();
    expect(pending.count).toBe(0);
    const a = write();
    const b = write();
    const tracked = pending.track(a.promise);
    expect(tracked).toBe(a.promise);
    pending.track(b.promise).catch(() => undefined);
    expect(pending.count).toBe(2);
    a.finish();
    await settle();
    expect(pending.count).toBe(1);
    b.fail(new Error('full'));
    await settle();
    expect(pending.count).toBe(0);
  });

  it('tells when it becomes busy and when the last write is done', async () => {
    const pending = pendingWrites();
    const heard: boolean[] = [];
    const unwatch = pending.watch((busy) => heard.push(busy));
    const a = write();
    const b = write();
    void pending.track(a.promise);
    void pending.track(b.promise);
    expect(heard).toEqual([true]);
    a.finish();
    await settle();
    expect(heard).toEqual([true]);
    b.finish();
    await settle();
    expect(heard).toEqual([true, false]);

    const c = write();
    void pending.track(c.promise);
    c.finish();
    await settle();
    expect(heard).toEqual([true, false, true, false]);

    unwatch();
    const d = write();
    void pending.track(d.promise);
    d.finish();
    await settle();
    expect(heard).toHaveLength(4);
  });

  it('tells every listener', () => {
    const pending = pendingWrites();
    const first: boolean[] = [];
    const second: boolean[] = [];
    pending.watch((busy) => first.push(busy));
    pending.watch((busy) => second.push(busy));
    void pending.track(write().promise);
    expect(first).toEqual([true]);
    expect(second).toEqual([true]);
  });
});
