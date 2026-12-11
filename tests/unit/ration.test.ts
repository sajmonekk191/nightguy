import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRation } from '../../src/content/ration';

beforeEach(() => vi.useFakeTimers({ toFake: ['performance'] }));
afterEach(() => vi.useRealTimers());

describe('createRation', () => {
  it('lets the first few turns through at once', () => {
    const wait = createRation(3, 1000);
    expect([wait(), wait(), wait()]).toEqual([0, 0, 0]);
  });

  it('spaces further turns one interval apart', () => {
    const wait = createRation(3, 1000);
    for (let turn = 0; turn < 3; turn++) wait();
    expect([wait(), wait()]).toEqual([1000, 2000]);
  });

  it('gives turns back as time passes', () => {
    const wait = createRation(3, 1000);
    for (let turn = 0; turn < 3; turn++) wait();
    vi.advanceTimersByTime(2000);
    expect([wait(), wait(), wait()]).toEqual([0, 0, 1000]);
  });

  it('never saves up more than its few turns at once', () => {
    const wait = createRation(3, 1000);
    vi.advanceTimersByTime(60_000);
    expect([wait(), wait(), wait(), wait()]).toEqual([0, 0, 0, 1000]);
  });
});
