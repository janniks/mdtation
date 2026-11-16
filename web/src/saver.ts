import type { Fault } from "./wire.ts";

export interface Timer {
  set(fn: () => void, ms: number): number;
  clear(id: number): void;
}

export interface Saver<T> {
  /** A new state to store; a save lands at most `ms` after the first change not yet stored. */
  change(next: T): void;
  /** Starts the save now, after the one in flight if any. */
  flush(): Promise<void>;
  /** Whether the newest state is not yet known to be stored. */
  dirty(): boolean;
}

/**
 * One writer for one store: saves run one after another, each against what the store is known to hold.
 * `write` gets the state and the stored one, null when that is unknown; after a failure it is null, so the next save writes everything.
 */
export function saver<T>(
  write: (next: T, last: T | null) => Promise<Fault | null>,
  fail: (err: Fault) => void,
  stored: T | null,
  timer: Timer,
  ms: number,
): Saver<T> {
  const state = { live: stored, stored, timer: 0, chain: Promise.resolve() };

  function flush(): Promise<void> {
    timer.clear(state.timer);
    state.timer = 0;
    state.chain = state.chain.then(async () => {
      const { live, stored: last } = state;
      if (live === last || live === null) {
        return;
      }
      const err = await write(live, last);
      state.stored = err ? null : live;
      if (err) {
        fail(err);
      }
    });
    return state.chain;
  }

  return {
    change(next) {
      state.live = next;
      if (state.timer === 0) {
        state.timer = timer.set(() => void flush(), ms);
      }
    },
    flush,
    dirty: () => state.live !== state.stored,
  };
}

/** The lock that one tab per browser holds for its whole life, so only one tab writes the store. */
export interface Locks {
  request(
    name: string,
    opts: { ifAvailable: true },
    fn: (lock: Lock | null) => Promise<void> | undefined,
  ): Promise<unknown>;
}

/** True when this tab got the lock and keeps it, or when the browser has no locks to take. */
export function hold(locks: Locks | undefined): Promise<boolean> {
  if (!locks) {
    return Promise.resolve(true);
  }
  return new Promise((done) => {
    locks
      .request("mdtation", { ifAvailable: true }, (lock) => {
        done(lock !== null);
        // Never settles: the lock is let go when the tab goes.
        return lock ? new Promise<void>(() => {}) : undefined;
      })
      .catch(() => done(true));
  });
}
