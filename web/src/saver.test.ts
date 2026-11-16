import { test } from "node:test";
import assert from "node:assert/strict";
import { hold, saver, type Locks, type Timer } from "./saver.ts";
import { Fault } from "./wire.ts";

/** A clock that only moves when the test says so. */
function clock() {
  const state = { now: 0, seq: 0, due: new Map<number, { at: number; fn: () => void }>() };
  const timer: Timer = {
    set(fn, ms) {
      state.seq += 1;
      state.due.set(state.seq, { at: state.now + ms, fn });
      return state.seq;
    },
    clear(id) {
      state.due.delete(id);
    },
  };
  async function tick(ms: number) {
    state.now += ms;
    for (const [id, job] of state.due) {
      if (job.at <= state.now) {
        state.due.delete(id);
        job.fn();
      }
    }
    await new Promise((done) => setImmediate(done));
  }
  return { timer, tick };
}

/** A store that records each write and can be told to fail or to wait. */
function store() {
  const log: [string, string | null][] = [];
  const state = { fail: false, gate: Promise.resolve() };
  async function write(next: string, last: string | null): Promise<Fault | null> {
    log.push([next, last]);
    await state.gate;
    return state.fail ? new Fault(503, "full") : null;
  }
  return { log, state, write };
}

test("keys typed without a pause are saved 400 ms after the first, not after the last", async () => {
  const { timer, tick } = clock();
  const { log, write } = store();
  const save = saver<string>(write, () => {}, "a", timer, 400);
  save.change("ab");
  await tick(300);
  save.change("abc");
  await tick(100);
  assert.deepEqual(log, [["abc", "a"]]);
  assert.equal(save.dirty(), false);
});

test("a change is dirty until its save is known to have landed", async () => {
  const { timer } = clock();
  const { state, write } = store();
  const valve = { open: () => {} };
  state.gate = new Promise((done) => (valve.open = done));
  const save = saver<string>(write, () => {}, "a", timer, 400);
  save.change("b");
  const saved = save.flush();
  assert.equal(save.dirty(), true);
  valve.open();
  await saved;
  assert.equal(save.dirty(), false);
});

test("a save starts only after the one before it is known, and is made against it", async () => {
  const { timer } = clock();
  const { log, state, write } = store();
  const valve = { open: () => {} };
  state.gate = new Promise((done) => (valve.open = done));
  const save = saver<string>(write, () => {}, "a", timer, 400);
  save.change("b");
  const first = save.flush();
  await new Promise((done) => setImmediate(done));
  save.change("c");
  const second = save.flush();
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(log, [["b", "a"]], "the second waits for the first");
  valve.open();
  await Promise.all([first, second]);
  assert.deepEqual(log, [
    ["b", "a"],
    ["c", "b"],
  ]);
});

test("after a failed save the next one writes everything and the failure is told", async () => {
  const { timer } = clock();
  const { log, state, write } = store();
  const told: string[] = [];
  const save = saver<string>(write, (err) => told.push(err.message), "a", timer, 400);
  state.fail = true;
  save.change("b");
  await save.flush();
  assert.equal(save.dirty(), true);
  state.fail = false;
  save.change("c");
  await save.flush();
  assert.deepEqual(log, [
    ["b", "a"],
    ["c", null],
  ]);
  assert.deepEqual(told, ["full"]);
});

test("a flush with nothing new writes nothing", async () => {
  const { timer } = clock();
  const { log, write } = store();
  const save = saver<string>(write, () => {}, "a", timer, 400);
  await save.flush();
  assert.deepEqual(log, []);
});

/** A lock manager for one name, shared by the tabs made from it. */
function locks(): Locks {
  const state = { held: false };
  return {
    request(_name, _opts, fn) {
      const got = !state.held;
      state.held ||= got;
      const lock: Lock = { mode: "exclusive", name: "mdtation" };
      return Promise.resolve(fn(got ? lock : null));
    },
  };
}

test("the first tab gets the lock and the second does not", async () => {
  const shared = locks();
  assert.equal(await hold(shared), true);
  assert.equal(await hold(shared), false);
});

test("a browser without locks lets the tab write as before", async () => {
  assert.equal(await hold(undefined), true);
});
