import { record } from "./parse.ts";
import { Fault, type Sheet } from "./wire.ts";

interface Opts {
  idb?: IDBFactory;
}

function fault(err: unknown, what: string): Fault {
  return new Fault(503, `storage: ${err instanceof Error ? err.message : what}`);
}

// IndexedDB fails in two ways: some calls throw at once (blocked storage, a missing store), the rest fail by event.
function attempt<T>(body: (done: (out: T | Fault) => void) => void): Promise<T | Fault> {
  return new Promise((done) => {
    try {
      body(done);
    } catch (err) {
      done(fault(err, "unavailable"));
    }
  });
}

function open(opts: Opts): Promise<IDBDatabase | Fault> {
  const idb = opts.idb ?? globalThis.indexedDB;
  if (!idb) {
    return Promise.resolve(new Fault(503, "storage: this browser offers no IndexedDB"));
  }
  return attempt((done) => {
    const req = idb.open("mdtation", 1);
    req.addEventListener("upgradeneeded", () => void req.result.createObjectStore("session"));
    req.addEventListener("success", () => done(req.result));
    req.addEventListener("error", () => done(fault(req.error, "cannot open")));
  });
}

export async function load(opts: Opts = {}): Promise<Sheet | Fault | null> {
  const db = await open(opts);
  if (db instanceof Fault) {
    return db;
  }
  try {
    return await attempt<Sheet | null>((done) => {
      const req = db.transaction("session").objectStore("session").get("doc");
      req.addEventListener("success", () =>
        done(req.result === undefined ? null : record(req.result)),
      );
      req.addEventListener("error", () => done(fault(req.error, "cannot read")));
    });
  } finally {
    db.close();
  }
}

export async function save(doc: Sheet, opts: Opts = {}): Promise<Fault | null> {
  const db = await open(opts);
  if (db instanceof Fault) {
    return db;
  }
  try {
    return await attempt<null>((done) => {
      const tx = db.transaction("session", "readwrite");
      tx.objectStore("session").put(doc, "doc");
      tx.addEventListener("complete", () => done(null));
      tx.addEventListener("error", () => done(fault(tx.error, "cannot write")));
      tx.addEventListener("abort", () => done(fault(tx.error, "write aborted")));
    });
  } finally {
    db.close();
  }
}
