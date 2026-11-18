import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { apply, blank } from "./apply.ts";
import { load, save } from "./db.ts";
import { Fault, type Ctx, type Op, type Session } from "./wire.ts";

function ctx(now: number): Ctx {
  return { now, by: "you", agent: false, id: () => `f${now}` };
}

function run(all: Session, id: string, op: Op, now: number): Session {
  const out = apply(all, id, op, ctx(now));
  assert.ok(!(out instanceof Fault), out instanceof Fault ? out.message : "");
  return out.all;
}

/** Two files, plan.md with three versions and notes.md with one. */
function two(): Session {
  const one = run(blank, "", { op: "open", name: "plan.md", text: "a\n" }, 1);
  const edited = run(
    run(one, "f1", { op: "put", text: "b\n" }, 2),
    "f1",
    { op: "put", text: "c\n" },
    3,
  );
  return run(edited, "", { op: "open", name: "notes.md", text: "n\n" }, 4);
}

function raw(idb: IDBFactory, version?: number): Promise<IDBDatabase> {
  return new Promise((done) => {
    const req = idb.open("mdtation", version);
    req.addEventListener("success", () => done(req.result));
  });
}

/** The store names written to while `body` runs, one entry per put. */
async function puts(body: () => Promise<unknown>): Promise<string[]> {
  const calls: string[] = [];
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
    calls.push(this.name);
    return put.apply(this, args);
  };
  try {
    await body();
  } finally {
    IDBObjectStore.prototype.put = put;
  }
  return calls;
}

test("a fresh store loads as no session", async () => {
  assert.equal(await load({ idb: new IDBFactory() }), null);
});

test("save then load returns an equal session, versions in order", async () => {
  const opts = { idb: new IDBFactory() };
  const all = two();
  assert.equal(await save(all, null, opts), null);
  assert.deepEqual(await load(opts), { all, lost: [] });
});

test("save then load keeps the versions of two files apart under the [id, n] key", async () => {
  const opts = { idb: new IDBFactory() };
  await save(two(), null, opts);
  const out = await load(opts);
  assert.ok(out && !(out instanceof Fault));
  assert.deepEqual(
    out.all.docs.map((d) => [d.name, d.versions.map((v) => v.text)]),
    [
      ["plan.md", ["a\n", "b\n", "c\n"]],
      ["notes.md", ["n\n"]],
    ],
  );
});

test("a second save after one edit writes one version record and the session", async () => {
  const opts = { idb: new IDBFactory() };
  const first = two();
  await save(first, null, opts);
  const next = run(first, "f1", { op: "put", text: "d\n" }, 5);
  assert.deepEqual(await puts(() => save(next, first, opts)), ["versions", "session"]);
  const out = await load(opts);
  assert.ok(out && !(out instanceof Fault));
  assert.equal(out.all.docs[0]?.versions.length, 4);
});

test("an amended version is written again, and nothing else", async () => {
  const opts = { idb: new IDBFactory() };
  const first = run(two(), "f1", { op: "edit", text: "cc\n" }, 100);
  await save(first, null, opts);
  const next = run(first, "f1", { op: "edit", text: "ccc\n" }, 110);
  assert.equal(next.docs[0]?.versions.length, first.docs[0]?.versions.length);
  assert.deepEqual(await puts(() => save(next, first, opts)), ["versions", "session"]);
  assert.equal((await load(opts)) instanceof Fault, false);
});

test("a version dropped by retention is deleted from the store", async () => {
  const opts = { idb: new IDBFactory() };
  const first = two();
  await save(first, null, opts);
  const fewer: Session = {
    ...first,
    docs: first.docs.map((d) =>
      d.id === "f1" ? { ...d, versions: d.versions.filter((v) => v.n !== 2) } : d,
    ),
  };
  await save(fewer, first, opts);
  const out = await load(opts);
  assert.ok(out && !(out instanceof Fault));
  assert.deepEqual(
    out.all.docs[0]?.versions.map((v) => v.n),
    [1, 3],
  );
});

test("a file gone from the session takes its versions with it", async () => {
  const opts = { idb: new IDBFactory() };
  const first = two();
  await save(first, null, opts);
  const fresh = run(blank, "", { op: "open", name: "new.md", text: "x\n" }, 9);
  await save(fresh, first, opts);
  assert.deepEqual(await load(opts), { all: fresh, lost: [] });
});

test("a database left by phase 1 opens empty, with no error", async () => {
  const opts = { idb: new IDBFactory() };
  const old = await new Promise<IDBDatabase>((done) => {
    const req = opts.idb.open("mdtation", 1);
    req.addEventListener("upgradeneeded", () => req.result.createObjectStore("session"));
    req.addEventListener("success", () => done(req.result));
  });
  await new Promise((done) => {
    const tx = old.transaction("session", "readwrite");
    tx.objectStore("session").put({ v: 1, name: "plan", text: "# Plan" }, "doc");
    tx.addEventListener("complete", done);
  });
  old.close();
  assert.equal(await load(opts), null);
  assert.equal(await save(two(), null, opts), null);
});

test("a file whose head names a missing version is left out, not a broken document, and the other file loads", async () => {
  const opts = { idb: new IDBFactory() };
  await save(two(), null, opts);
  const db = await raw(opts.idb);
  await new Promise((done) => {
    const tx = db.transaction("versions", "readwrite");
    tx.objectStore("versions").delete(["f1", 3]);
    tx.addEventListener("complete", done);
  });
  db.close();
  const out = await load(opts);
  assert.ok(out && !(out instanceof Fault));
  assert.deepEqual(
    out.all.docs.map((d) => d.name),
    ["notes.md"],
  );
  assert.match(out.lost.join(" "), /head/);
});

test("a database without the stores loads and saves as faults, not throws", async () => {
  const opts = { idb: new IDBFactory() };
  (await raw(opts.idb, 2)).close();
  assert.ok((await load(opts)) instanceof Fault);
  assert.ok((await save(two(), null, opts)) instanceof Fault);
});

test("a closed file is stored whole under its own key, and comes back after a load", async () => {
  const opts = { idb: new IDBFactory() };
  const first = two();
  await save(first, null, opts);
  const closed = run(first, "f1", { op: "close" }, 5);
  assert.deepEqual(await puts(() => save(closed, first, opts)), ["session", "session"]);
  assert.deepEqual(await load(opts), { all: closed, lost: [] });
  const db = await raw(opts.idb);
  const rows = await new Promise<unknown[]>((done) => {
    const req = db.transaction("versions").objectStore("versions").getAll();
    req.addEventListener("success", () => done(req.result));
  });
  db.close();
  assert.deepEqual(
    rows.map((r) => (typeof r === "object" && r !== null && "id" in r ? r.id : null)),
    ["f4"],
  );
});

test("a save that leaves the spare alone does not write it again", async () => {
  const opts = { idb: new IDBFactory() };
  const closed = run(two(), "f1", { op: "close" }, 5);
  await save(closed, null, opts);
  const next = run(closed, "f4", { op: "put", text: "m\n" }, 6);
  assert.deepEqual(await puts(() => save(next, closed, opts)), ["versions", "session"]);
});

test("bringing a file back stores its versions again and empties the spare", async () => {
  const opts = { idb: new IDBFactory() };
  const closed = run(two(), "f1", { op: "close" }, 5);
  await save(closed, null, opts);
  const back = run(closed, "", { op: "back" }, 6);
  await save(back, closed, opts);
  const out = await load(opts);
  assert.ok(out && !(out instanceof Fault));
  assert.equal(out.all.spare, undefined);
  assert.deepEqual(
    out.all.docs.map((d) => [d.name, d.versions.length]),
    [
      ["notes.md", 1],
      ["plan.md", 3],
    ],
  );
});
