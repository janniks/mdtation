import { record } from "./parse.ts";
import { Fault, type Session, type Version } from "./wire.ts";

interface Opts {
  idb?: IDBFactory;
}

// Version 1 was phase 1's single record; it is cleared, not migrated.
const VERSION = 2;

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

// One connection per factory, kept open: a save made while the page unloads must not wait for an open.
const conns = new WeakMap<IDBFactory, Promise<IDBDatabase | Fault>>();

function open(opts: Opts): Promise<IDBDatabase | Fault> {
  const idb = opts.idb ?? globalThis.indexedDB;
  if (!idb) {
    return Promise.resolve(new Fault(503, "storage: this browser offers no IndexedDB"));
  }
  const kept = conns.get(idb);
  if (kept) {
    return kept;
  }
  const conn = attempt<IDBDatabase>((done) => {
    const req = idb.open("mdtation", VERSION);
    req.addEventListener("upgradeneeded", () => {
      const db = req.result;
      for (const name of Array.from(db.objectStoreNames)) {
        db.deleteObjectStore(name);
      }
      db.createObjectStore("session");
      db.createObjectStore("versions", { keyPath: ["id", "n"] });
    });
    req.addEventListener("success", () => {
      const db = req.result;
      // A newer page wants to upgrade: let it, and open again on the next call.
      db.addEventListener("versionchange", () => {
        db.close();
        conns.delete(idb);
      });
      db.addEventListener("close", () => conns.delete(idb));
      done(db);
    });
    req.addEventListener("error", () => done(fault(req.error, "cannot open")));
  });
  conns.set(idb, conn);
  conn.then((out) => out instanceof Fault && conns.delete(idb));
  return conn;
}

/** Gives each stored file its version rows, so `record` checks the whole session at once. */
function join(session: unknown, rows: unknown[]): unknown {
  if (
    typeof session !== "object" ||
    session === null ||
    !("docs" in session) ||
    !Array.isArray(session.docs)
  ) {
    return session;
  }
  const docs: unknown[] = session.docs.map((doc: unknown) => {
    if (typeof doc !== "object" || doc === null || !("id" in doc)) {
      return doc;
    }
    const versions = rows.filter(
      (row) => typeof row === "object" && row !== null && "id" in row && row.id === doc.id,
    );
    return { ...doc, versions };
  });
  return { ...session, docs };
}

/** One read transaction: the session and every version. */
export async function load(opts: Opts = {}): Promise<Session | Fault | null> {
  const db = await open(opts);
  if (db instanceof Fault) {
    return db;
  }
  return attempt<Session | Fault | null>((done) => {
    const tx = db.transaction(["session", "versions"]);
    const session = tx.objectStore("session").get("session");
    const rows = tx.objectStore("versions").getAll();
    tx.addEventListener("complete", () => {
      const raw: unknown = session.result;
      done(raw === undefined ? null : record(join(raw, rows.result)));
    });
    tx.addEventListener("error", () => done(fault(tx.error, "cannot read")));
    tx.addEventListener("abort", () => done(fault(tx.error, "read aborted")));
  });
}

/**
 * One write transaction: the session without versions, the versions new or changed since `last`, and deletes for the dropped.
 * Versions are never changed in place, so a changed one is a different object. With no `last`, every version is written again.
 */
export async function save(
  all: Session,
  last: Session | null,
  opts: Opts = {},
): Promise<Fault | null> {
  const db = await open(opts);
  if (db instanceof Fault) {
    return db;
  }
  return attempt<null>((done) => {
    const tx = db.transaction(["session", "versions"], "readwrite");
    const store = tx.objectStore("versions");
    const before = new Map<string, Version[]>((last?.docs ?? []).map((d) => [d.id, d.versions]));
    if (!last) {
      store.clear();
    }
    for (const doc of all.docs) {
      const old = before.get(doc.id) ?? [];
      for (const v of doc.versions.filter((x) => !old.includes(x))) {
        store.put({ id: doc.id, ...v });
      }
    }
    for (const doc of last?.docs ?? []) {
      const kept = all.docs.find((d) => d.id === doc.id)?.versions ?? [];
      for (const v of doc.versions.filter((x) => !kept.some((k) => k.n === x.n))) {
        store.delete([doc.id, v.n]);
      }
    }
    const docs = all.docs.map(({ versions: _, ...rest }) => rest);
    tx.objectStore("session").put({ ...all, docs }, "session");
    tx.addEventListener("complete", () => done(null));
    tx.addEventListener("error", () => done(fault(tx.error, "cannot write")));
    tx.addEventListener("abort", () => done(fault(tx.error, "write aborted")));
  });
}
