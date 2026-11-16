import { FILES, LIMIT } from "./apply.ts";
import { Fault, type Doc, type Event, type Session, type Version } from "./wire.ts";

type Obj = Record<string, unknown>;

/** Reads fields of untrusted json; the first bad one is kept as the fault, and reading goes on with a stand-in. */
function reader() {
  const state: { fault: Fault | null } = { fault: null };
  const bad = <T>(path: string, what: string, stand: T): T => {
    state.fault ??= new Fault(400, `record: ${path} ${what}`);
    return stand;
  };
  return {
    fault: () => state.fault,
    bad,
    obj: (x: unknown, path: string): Obj =>
      typeof x === "object" && x !== null && !Array.isArray(x)
        ? Object.fromEntries(Object.entries(x))
        : bad(path, "must be an object", {}),
    num: (x: Obj, key: string, path: string): number => {
      const v = x[key];
      return typeof v === "number" && Number.isFinite(v)
        ? v
        : bad(`${path}${key}`, "must be a number", 0);
    },
    count: (x: Obj, key: string, path: string): number => {
      const v = x[key];
      return Number.isInteger(v) && typeof v === "number" && v >= 1
        ? v
        : bad(`${path}${key}`, "must be a whole number of at least 1", 1);
    },
    text: (x: Obj, key: string, path: string): string => {
      const v = x[key];
      if (typeof v !== "string") {
        return bad(`${path}${key}`, "must be a string", "");
      }
      return v.length > LIMIT ? bad(`${path}${key}`, `must be at most ${LIMIT} characters`, "") : v;
    },
    str: (x: Obj, key: string, path: string): string => {
      const v = x[key];
      return typeof v === "string" ? v : bad(`${path}${key}`, "must be a string", "");
    },
    list: (x: Obj, key: string, path: string): unknown[] => {
      const v = x[key];
      return Array.isArray(v) ? v : bad(`${path}${key}`, "must be a list", []);
    },
  };
}

type Reader = ReturnType<typeof reader>;

function version(r: Reader, raw: unknown, path: string): Version {
  const x = r.obj(raw, path);
  const at = `${path}.`;
  const out: Version = {
    n: r.count(x, "n", at),
    at: r.num(x, "at", at),
    by: r.str(x, "by", at),
    began: r.num(x, "began", at),
    text: r.text(x, "text", at),
  };
  return {
    ...out,
    ...(x.name === undefined ? {} : { name: r.str(x, "name", at) }),
    ...(x.from === undefined ? {} : { from: r.num(x, "from", at) }),
  };
}

function event(r: Reader, raw: unknown, path: string): Event {
  const x = r.obj(raw, path);
  const at = `${path}.`;
  const base = {
    seq: r.num(x, "seq", at),
    at: r.num(x, "at", at),
    by: r.str(x, "by", at),
    file: r.str(x, "file", at),
    version: r.num(x, "version", at),
  };
  if (x.event === "write") {
    const ranges = r.list(x, "ranges", at).map((pair, i): [number, number] => {
      const items: unknown[] = Array.isArray(pair) ? pair : [];
      const [a, b] = items;
      return items.length === 2 && typeof a === "number" && typeof b === "number"
        ? [a, b]
        : r.bad(`${at}ranges[${i}]`, "must be two numbers", [0, 0]);
    });
    return { ...base, event: "write", ranges };
  }
  if (x.event === "check") {
    return { ...base, event: "check", name: r.str(x, "name", at) };
  }
  // Comment events are made from phase 3 on; until then the store holds none.
  return r.bad(`${at}event`, "must be write or check", { ...base, event: "check", name: "" });
}

function doc(r: Reader, raw: unknown, path: string): Doc {
  const x = r.obj(raw, path);
  const at = `${path}.`;
  const versions = r.list(x, "versions", at).map((v, i) => version(r, v, `${at}versions[${i}]`));
  const file = r.obj(x.file, `${at}file`);
  // Threads are parsed from phase 3 on, which writes the first comment.
  if (
    r.list(file, "comments", `${at}file.`).length > 0 ||
    r.list(file, "marks", `${at}file.`).length > 0
  ) {
    r.bad(`${at}file`, "must hold no comments yet", null);
  }
  const spots = Object.fromEntries(
    Object.entries(r.obj(x.spots, `${at}spots`)).map(([id, s]) => {
      const spot = r.obj(s, `${at}spots.${id}`);
      return [
        id,
        {
          n: r.num(spot, "n", `${at}spots.${id}.`),
          line: r.num(spot, "line", `${at}spots.${id}.`),
        },
      ];
    }),
  );
  const out: Doc = {
    id: r.str(x, "id", at),
    name: r.str(x, "name", at),
    text: r.text(x, "text", at),
    file: { comments: [], marks: [] },
    spots,
    versions,
    head: r.count(x, "head", at),
    kept: r.num(x, "kept", at),
    news: r.num(x, "news", at),
  };
  const head = versions.find((v) => v.n === out.head);
  if (!head) {
    r.bad(`${at}head`, "must name a stored version", null);
  }
  if (head && head.text !== out.text) {
    r.bad(`${at}text`, "must equal the text of the head version", null);
  }
  if (versions.some((v, i) => i > 0 && v.n <= (versions[i - 1]?.n ?? 0))) {
    r.bad(`${at}versions`, "must rise by n", null);
  }
  if (x.images !== undefined && x.images !== true) {
    r.bad(`${at}images`, "must be true or absent", null);
  }
  return {
    ...out,
    ...(x.served === undefined ? {} : { served: r.str(x, "served", at) }),
    ...(x.saved === undefined ? {} : { saved: r.num(x, "saved", at) }),
    ...(x.images === true ? { images: true } : {}),
  };
}

/** The session from storage or a bundle, its docs carrying their versions; a 400 fault names the first bad field. */
export function record(raw: unknown): Session | Fault {
  const r = reader();
  const x = r.obj(raw, "record");
  const shape = r.fault();
  if (shape) {
    return shape;
  }
  if (x.v !== 2) {
    return new Fault(400, "record: v must be 2");
  }
  const out: Session = {
    v: 2,
    docs: r.list(x, "docs", "").map((d, i) => doc(r, d, `docs[${i}]`)),
    front: r.str(x, "front", ""),
    events: r.list(x, "events", "").map((e, i) => event(r, e, `events[${i}]`)),
    seq: r.num(x, "seq", ""),
    seen: r.num(x, "seen", ""),
    sent: r.num(x, "sent", ""),
    ...(x.secret === undefined ? {} : { secret: r.str(x, "secret", "") }),
  };
  const ids = new Set(out.docs.map((d) => d.id));
  if (ids.size < out.docs.length) {
    r.bad("docs", "must have distinct ids", null);
  }
  if (new Set(out.docs.map((d) => d.name)).size < out.docs.length) {
    r.bad("docs", "must have distinct names", null);
  }
  if (out.docs.length > FILES) {
    r.bad("docs", `must be at most ${FILES}`, null);
  }
  if (out.front !== "" && !ids.has(out.front)) {
    r.bad("front", "must name a file", null);
  }
  if (out.events.some((e) => e.seq > out.seq)) {
    r.bad("seq", "must be at least the seq of every event", null);
  }
  return r.fault() ?? out;
}
