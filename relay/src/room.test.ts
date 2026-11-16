import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { type Answer, type Call, type Clock, Room, type Socket } from "./room.ts";

// sha256("abc"), see token.test.ts.
const SECRET = "abc";
const TOKEN = "ba7816bf8f01cfea414140de5dae2223";

class Fake implements Clock {
  at = 0;
  timers = new Set<{ at: number; run: () => void }>();
  now() {
    return this.at;
  }
  after(ms: number, run: () => void) {
    const timer = { at: this.at + ms, run };
    this.timers.add(timer);
    return () => {
      this.timers.delete(timer);
    };
  }
  async tick(ms: number) {
    this.at += ms;
    for (const timer of [...this.timers].toSorted((a, b) => a.at - b.at)) {
      if (timer.at <= this.at && this.timers.delete(timer)) timer.run();
    }
    await flush();
  }
}

class Tab implements Socket {
  sent: string[] = [];
  closed: [number, string][] = [];
  send(text: string) {
    this.sent.push(text);
  }
  close(code: number, why: string) {
    this.closed.push([code, why]);
  }
  // The calls the relay forwarded, without the proof frame.
  calls(): { id: string; method: string; path: string; query: string; body: string }[] {
    return this.sent.map((text) => JSON.parse(text)).filter((frame) => "id" in frame);
  }
}

// Settles promise callbacks without a timer.
const flush = () => new Promise<void>((done) => setImmediate(done));

const call = (path: string, query = "", body = ""): Call => ({
  method: path === "/doc" && body ? "PUT" : "GET",
  path,
  query,
  body,
  bytes: new TextEncoder().encode(body).length,
});

// Tracks whether a call has answered yet, without awaiting it.
function track(promise: Promise<Answer>): () => Answer | undefined {
  const box: { answer?: Answer } = {};
  promise.then((answer) => {
    box.answer = answer;
  });
  return () => box.answer;
}

const rooms: [Fake, Room][] = [];

async function setup() {
  const clock = new Fake();
  const ids = { n: 0 };
  const room = new Room(clock, () => String(++ids.n));
  const tab = new Tab();
  rooms.push([clock, room]);
  assert.equal(await room.host(tab, SECRET, TOKEN), true);
  return { clock, room, tab };
}

afterEach(async () => {
  for (const [clock, room] of rooms.splice(0)) {
    await flush();
    assert.equal(room.pending.size, 0, "a call is still pending");
    assert.equal(clock.timers.size, 0, "a timer is still set");
  }
});

test("a hosted tab is told it proved the room", async () => {
  const { tab } = await setup();
  assert.deepEqual(tab.sent, ['{"proved":true}']);
});

test("a call reaches the host socket as id, method, path, query and body, and the answer with that id resolves it", async () => {
  const { room, tab } = await setup();
  const out = track(room.call(call("/doc", "?comments=1", "# Title\n")));
  assert.deepEqual(tab.calls(), [
    { id: "1", method: "PUT", path: "/doc", query: "?comments=1", body: "# Title\n" },
  ]);
  room.message(JSON.stringify({ id: "1", status: 200, type: "text/markdown", body: "# Title\n" }));
  await flush();
  assert.deepEqual(out(), { status: 200, type: "text/markdown", body: "# Title\n" });
});

test("two calls at once resolve to their own answers", async () => {
  const { room } = await setup();
  const one = track(room.call(call("/doc")));
  const two = track(room.call(call("/threads")));
  room.message(JSON.stringify({ id: "2", status: 200, body: "threads" }));
  room.message(JSON.stringify({ id: "1", status: 200, body: "doc" }));
  await flush();
  assert.equal(one()?.body, "doc");
  assert.equal(two()?.body, "threads");
});

test("an answer without a type or body passes as empty plain text", async () => {
  const { room } = await setup();
  const out = track(room.call(call("/reply")));
  room.message(JSON.stringify({ id: "1", status: 201 }));
  await flush();
  assert.deepEqual(out(), { status: 201, type: "text/plain; charset=utf-8", body: "" });
});

test("with no host a call answers 503 at once", async () => {
  const clock = new Fake();
  const room = new Room(clock, () => "1");
  rooms.push([clock, room]);
  const answer = await room.call(call("/doc"));
  assert.equal(answer.status, 503);
  assert.equal(answer.body, "the document is not open, ask the person to open it\n");
});

test("when the host goes mid-call every pending call answers 503", async () => {
  const { room, tab } = await setup();
  const one = track(room.call(call("/doc")));
  const two = track(room.call(call("/wait")));
  room.gone(tab);
  await flush();
  assert.equal(one()?.status, 503);
  assert.equal(two()?.status, 503);
  assert.equal(one()?.body, "the page went away, try again\n");
});

test("after the host goes, an answer frame and a new call carry no document text", async () => {
  const { room, tab } = await setup();
  const one = track(room.call(call("/doc")));
  room.gone(tab);
  room.message(JSON.stringify({ id: "1", status: 200, body: "# Secret plans" }));
  const two = await room.call(call("/doc"));
  await flush();
  assert.equal(one()?.body, "the page went away, try again\n");
  assert.equal(two.body, "the document is not open, ask the person to open it\n");
});

test("a silent host gives 504 after 10 s on a call that is not a wait", async () => {
  const { clock, room } = await setup();
  const out = track(room.call(call("/doc")));
  await clock.tick(9_999);
  assert.equal(out(), undefined);
  await clock.tick(1);
  assert.equal(out()?.status, 504);
  assert.equal(out()?.body, "the page did not answer in time\n");
});

const waits: [string, string, number][] = [
  ["a wait with no for answers 204 at 100 s (90 plus 10)", "", 100],
  ["a wait with for=20 answers 204 at 30 s", "?for=20", 30],
  ["a wait with for=580 answers 204 at 590 s", "?for=580&ack=4", 590],
  ["a wait with for=5000 is held as 590 and answers 204 at 600 s", "?for=5000", 600],
  ["a wait with for=abc is held as the default", "?for=abc", 100],
  ["a wait with for=-1 is held as the default", "?for=-1", 100],
  ["a wait with an empty for is held as the default", "?for=", 100],
  ["a wait with for=0 answers 204 at 10 s", "?for=0", 10],
];

for (const [name, query, seconds] of waits) {
  test(name, async () => {
    const { clock, room } = await setup();
    const out = track(room.call(call("/wait", query)));
    await clock.tick(seconds * 1000 - 1);
    assert.equal(out(), undefined);
    await clock.tick(1);
    assert.deepEqual(out(), { status: 204, type: "text/plain; charset=utf-8", body: "" });
  });
}

test("the tab's own answer before the deadline wins, and the timer is cancelled", async () => {
  const { clock, room } = await setup();
  const out = track(room.call(call("/wait", "?for=20")));
  await clock.tick(5_000);
  assert.equal(clock.timers.size, 1);
  room.message(JSON.stringify({ id: "1", status: 200, type: "application/json", body: "{}" }));
  await flush();
  assert.equal(out()?.status, 200);
  assert.equal(clock.timers.size, 0);
});

test("a second wait answers the first with 409 and the take-over line, and is itself held", async () => {
  const { clock, room } = await setup();
  const one = track(room.call(call("/wait")));
  const two = track(room.call(call("/wait", "?for=20")));
  await flush();
  assert.equal(one()?.status, 409);
  assert.equal(one()?.body, "another agent took over this room, stop\n");
  assert.equal(two(), undefined);
  assert.equal(clock.timers.size, 1);
  await clock.tick(30_000);
  assert.equal(two()?.status, 204);
});

test("a wait does not take over a call that is not a wait", async () => {
  const { room } = await setup();
  const doc = track(room.call(call("/doc")));
  const wait = track(room.call(call("/wait")));
  await flush();
  assert.equal(doc(), undefined);
  room.message(JSON.stringify({ id: "1", status: 200, body: "doc" }));
  room.message(JSON.stringify({ id: "2", status: 204 }));
  await flush();
  assert.equal(doc()?.body, "doc");
  assert.equal(wait()?.status, 204);
});

test("a wrong secret makes host return false, closes the socket, and calls still answer 503", async () => {
  const clock = new Fake();
  const room = new Room(clock, () => "1");
  const tab = new Tab();
  rooms.push([clock, room]);
  assert.equal(await room.host(tab, "abd", TOKEN), false);
  assert.deepEqual(tab.closed, [[4003, "refused"]]);
  assert.deepEqual(tab.sent, []);
  assert.equal((await room.call(call("/doc"))).status, 503);
});

test("a wrong secret does not disturb the tab that holds the room", async () => {
  const { room, tab } = await setup();
  const out = track(room.call(call("/doc")));
  assert.equal(await room.host(new Tab(), "abd", TOKEN), false);
  room.message(JSON.stringify({ id: "1", status: 200, body: "doc" }));
  await flush();
  assert.equal(out()?.body, "doc");
  assert.deepEqual(tab.closed, []);
});

test("a second host with the right secret replaces the first, which is closed with replaced", async () => {
  const { room, tab } = await setup();
  const next = new Tab();
  assert.equal(await room.host(next, SECRET, TOKEN), true);
  assert.deepEqual(tab.closed, [[4000, "replaced"]]);
  const out = track(room.call(call("/doc")));
  assert.equal(next.calls().length, 1);
  assert.equal(tab.calls().length, 0);
  room.message(JSON.stringify({ id: "1", status: 200, body: "doc" }));
  await flush();
  assert.equal(out()?.body, "doc");
});

test("a tab that reconnects while calls are pending answers them 503 and takes the next ones", async () => {
  const { room, tab } = await setup();
  const old = track(room.call(call("/wait")));
  const next = new Tab();
  await room.host(next, SECRET, TOKEN);
  await flush();
  assert.equal(old()?.status, 503);
  assert.deepEqual(tab.closed, [[4000, "replaced"]]);
  const out = track(room.call(call("/wait")));
  room.message(JSON.stringify({ id: "2", status: 204 }));
  await flush();
  assert.equal(out()?.status, 204);
});

test("gone from a socket that was already replaced changes nothing", async () => {
  const { room, tab } = await setup();
  const next = new Tab();
  await room.host(next, SECRET, TOKEN);
  const out = track(room.call(call("/doc")));
  room.gone(tab);
  await flush();
  assert.equal(out(), undefined);
  room.message(JSON.stringify({ id: "1", status: 200, body: "doc" }));
  await flush();
  assert.equal(out()?.body, "doc");
});

test("the ninth pending call answers 429", async () => {
  const { room } = await setup();
  const held = Array.from({ length: 8 }, () => track(room.call(call("/doc"))));
  const ninth = await room.call(call("/doc"));
  assert.equal(ninth.status, 429);
  assert.equal(ninth.body, "too many calls pending, wait for an answer\n");
  for (const id of ["1", "2", "3", "4", "5", "6", "7", "8"]) {
    room.message(JSON.stringify({ id, status: 200 }));
  }
  await flush();
  assert.equal(held.filter((out) => out()?.status === 200).length, 8);
});

test("a wait taking over a full room still fits", async () => {
  const { room, tab } = await setup();
  const old = track(room.call(call("/wait")));
  Array.from({ length: 7 }, () => track(room.call(call("/doc"))));
  const next = track(room.call(call("/wait")));
  await flush();
  assert.equal(old()?.status, 409);
  assert.equal(next(), undefined);
  room.gone(tab);
});

test("a body of 1,000,001 bytes answers 413, and one of 1,000,000 bytes passes", async () => {
  const { room, tab } = await setup();
  // 500,000 two-byte characters: half the cap in characters, exactly the cap in bytes.
  const body = "é".repeat(500_000);
  const big = await room.call(call("/doc", "", body + "a"));
  assert.equal(big.status, 413);
  assert.equal(big.body, "body over 1 MB\n");
  const out = track(room.call(call("/doc", "", body)));
  assert.equal(tab.calls().length, 1);
  room.message(JSON.stringify({ id: "1", status: 200 }));
  await flush();
  assert.equal(out()?.status, 200);
});

test("call 121 inside a minute answers 429, and the count starts again a minute later", async () => {
  const clock = new Fake();
  const room = new Room(clock, () => "1");
  rooms.push([clock, room]);
  const first = await Promise.all(Array.from({ length: 120 }, () => room.call(call("/doc"))));
  assert.deepEqual(new Set(first.map((answer) => answer.status)), new Set([503]));
  const over = await room.call(call("/doc"));
  assert.equal(over.status, 429);
  assert.equal(over.body, "over 120 calls a minute, slow down\n");
  await clock.tick(59_999);
  assert.equal((await room.call(call("/doc"))).status, 429);
  await clock.tick(1);
  assert.equal((await room.call(call("/doc"))).status, 503);
});

test("an answer frame with an unknown id is dropped", async () => {
  const { clock, room } = await setup();
  const out = track(room.call(call("/doc")));
  room.message(JSON.stringify({ id: "7", status: 200, body: "doc" }));
  await flush();
  assert.equal(out(), undefined);
  await clock.tick(10_000);
  assert.equal(out()?.status, 504);
});

const broken: [string, string][] = [
  ["not json", "{id: 1"],
  ["json that is not an object", "[1, 200]"],
  ["no status", JSON.stringify({ id: "1", body: "doc" })],
  ["a status below range", JSON.stringify({ id: "1", status: 99 })],
  ["a status above range", JSON.stringify({ id: "1", status: 600 })],
  ["an id that is not text", JSON.stringify({ id: 1, status: 200 })],
  ["an empty type", JSON.stringify({ id: "1", status: 200, type: "" })],
  ["a status that is not a whole number", JSON.stringify({ id: "1", status: 200.5 })],
  ["a body that is not text", JSON.stringify({ id: "1", status: 200, body: { doc: 1 } })],
  [
    "a type with a line break",
    JSON.stringify({ id: "1", status: 200, type: "text/plain\r\nx: y" }),
  ],
];

for (const [name, text] of broken) {
  test(`an answer frame with ${name} is dropped and the call runs to its deadline`, async () => {
    const { clock, room } = await setup();
    const out = track(room.call(call("/doc")));
    room.message(text);
    await flush();
    assert.equal(out(), undefined);
    await clock.tick(10_000);
    assert.equal(out()?.status, 504);
  });
}

test("a room rebuilt around a live host socket forwards calls to it", async () => {
  const clock = new Fake();
  const tab = new Tab();
  const room = new Room(clock, () => "1", tab);
  rooms.push([clock, room]);
  const out = track(room.call(call("/doc")));
  assert.equal(tab.calls().length, 1);
  room.message(JSON.stringify({ id: "1", status: 200, body: "doc" }));
  await flush();
  assert.equal(out()?.body, "doc");
});

test("a host socket that throws on send leaves no call pending and no timer", async () => {
  const { clock, room, tab } = await setup();
  tab.send = () => {
    throw new Error("socket closed");
  };
  await assert.rejects(room.call(call("/wait")));
  assert.equal(room.pending.size, 0);
  assert.equal(clock.timers.size, 0);
});
