import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { load, save } from "./db.ts";
import { Fault } from "./wire.ts";

test("a fresh store loads as no document", async () => {
  assert.equal(await load({ idb: new IDBFactory() }), null);
});

test("a saved document loads back equal", async () => {
  const opts = { idb: new IDBFactory() };
  const doc = { v: 1, name: "plan", text: "# Plan\n\nbody" } as const;
  assert.equal(await save(doc, opts), null);
  assert.deepEqual(await load(opts), doc);
});

test("a second save replaces the first", async () => {
  const opts = { idb: new IDBFactory() };
  await save({ v: 1, name: "a", text: "one" }, opts);
  await save({ v: 1, name: "b", text: "two" }, opts);
  assert.deepEqual(await load(opts), { v: 1, name: "b", text: "two" });
});

test("a corrupt stored record loads as an error, not a document", async () => {
  const opts = { idb: new IDBFactory() };
  await save({ v: 1, name: "a", text: "one" }, opts);
  const db = await new Promise<IDBDatabase>((done) => {
    const req = opts.idb.open("mdtation");
    req.onsuccess = () => done(req.result);
  });
  await new Promise((done) => {
    const tx = db.transaction("session", "readwrite");
    tx.objectStore("session").put({ v: 9 }, "doc");
    tx.oncomplete = done;
  });
  db.close();
  assert.ok((await load(opts)) instanceof Fault);
});

test("a database without the session store loads and saves as faults, not throws", async () => {
  const opts = { idb: new IDBFactory() };
  const db = await new Promise<IDBDatabase>((done) => {
    const req = opts.idb.open("mdtation", 1);
    req.addEventListener("success", () => done(req.result));
  });
  db.close();
  assert.ok((await load(opts)) instanceof Fault);
  assert.ok((await save({ v: 1, name: "a", text: "b" }, opts)) instanceof Fault);
});
