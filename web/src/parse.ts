import type { Anchor, Comment } from "../../src/core/comment.ts";
import { FILES, LIMIT } from "./apply.ts";
import { tidy, unique } from "./links.ts";
import { NOTE } from "./threads.ts";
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
    index: (x: Obj, key: string, path: string): number => {
      const v = x[key];
      return Number.isInteger(v) && typeof v === "number" && v >= 0
        ? v
        : bad(`${path}${key}`, "must be a whole number of at least 0", 0);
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
    note: (x: Obj, key: string, path: string): string => {
      const v = x[key];
      if (typeof v !== "string") {
        return bad(`${path}${key}`, "must be a string", "");
      }
      return v.length > NOTE ? bad(`${path}${key}`, `must be at most ${NOTE} characters`, "") : v;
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
    ...(x.gone === undefined ? {} : { gone: r.str(x, "gone", at) }),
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
  if (x.event === "comment") {
    const what = x.what;
    if (what !== "new" && what !== "edit" && what !== "archive" && what !== "restore") {
      return r.bad(`${at}what`, "must be new, edit, archive or restore", {
        ...base,
        event: "check",
        name: "",
      });
    }
    return {
      ...base,
      event: "comment",
      what,
      id: r.str(x, "id", at),
      line: r.count(x, "line", at),
      text: r.note(x, "text", at),
      ...(x.quote === undefined ? {} : { quote: r.note(x, "quote", at) }),
      ...(x.re === undefined ? {} : { re: r.str(x, "re", at) }),
    };
  }
  return r.bad(`${at}event`, "must be comment, write or check", {
    ...base,
    event: "check",
    name: "",
  });
}

function anchor(r: Reader, raw: unknown, path: string): Anchor {
  const x = r.obj(raw, path);
  const at = `${path}.`;
  if (x.kind === "heading") {
    const slug = r
      .list(x, "slug", at)
      .map((s, i) =>
        typeof s === "string" ? s : r.bad(`${at}slug[${i}]`, "must be a string", ""),
      );
    return { kind: "heading", slug };
  }
  if (x.kind === "line") {
    const n = r.index(x, "n", at);
    return x.text === undefined
      ? { kind: "line", n }
      : { kind: "line", n, text: r.text(x, "text", at) };
  }
  return r.bad(`${at}kind`, "must be heading or line", { kind: "line", n: 0 });
}

function comment(r: Reader, raw: unknown, path: string): Comment {
  const x = r.obj(raw, path);
  const at = `${path}.`;
  const out: Comment = {
    id: r.str(x, "id", at),
    anchor: anchor(r, x.anchor, `${at}anchor`),
    text: r.note(x, "text", at),
    createdAt: r.num(x, "createdAt", at),
  };
  if (!out.id) {
    r.bad(`${at}id`, "must not be empty", null);
  }
  if (!out.text.trim()) {
    r.bad(`${at}text`, "must not be blank", null);
  }
  for (const flag of ["agent", "lost"]) {
    if (x[flag] !== undefined && x[flag] !== true) {
      r.bad(`${at}${flag}`, "must be true or absent", null);
    }
  }
  if (x.agent === true && x.author === undefined) {
    r.bad(`${at}agent`, "needs an author", null);
  }
  return {
    ...out,
    ...(x.quote === undefined ? {} : { quote: r.note(x, "quote", at) }),
    ...(x.author === undefined ? {} : { author: r.str(x, "author", at) }),
    ...(x.agent === true ? { agent: true } : {}),
    ...(x.re === undefined ? {} : { re: r.str(x, "re", at) }),
    ...(x.lost === true ? { lost: true } : {}),
    ...(x.archivedAt === undefined ? {} : { archivedAt: r.num(x, "archivedAt", at) }),
  };
}

/** Each top comment has a spot on a stored version, each reply answers a top comment of the same file. */
function threads(r: Reader, comments: Comment[], doc: Doc, at: string): void {
  const tops = new Set(comments.filter((c) => c.re === undefined).map((c) => c.id));
  comments.forEach((c, i) => {
    if (c.re !== undefined && !tops.has(c.re)) {
      r.bad(`${at}file.comments[${i}].re`, "must name a top comment of this file", null);
    }
    if (c.re === undefined && !Object.hasOwn(doc.spots, c.id)) {
      r.bad(`${at}spots`, `must hold a spot for ${c.id}`, null);
    }
  });
  for (const [id, spot] of Object.entries(doc.spots)) {
    const origin = doc.versions.find((v) => v.n === spot.n);
    if (!tops.has(id)) {
      r.bad(`${at}spots.${id}`, "must name a top comment", null);
    }
    if (!origin) {
      r.bad(`${at}spots.${id}.n`, "must name a stored version", null);
    }
    if (origin && spot.line >= origin.text.split("\n").length) {
      r.bad(`${at}spots.${id}.line`, "must be a line of its version", null);
    }
  }
}

function doc(r: Reader, raw: unknown, path: string): Doc {
  const x = r.obj(raw, path);
  const at = `${path}.`;
  const versions = r.list(x, "versions", at).map((v, i) => version(r, v, `${at}versions[${i}]`));
  const file = r.obj(x.file, `${at}file`);
  const comments = r
    .list(file, "comments", `${at}file.`)
    .map((c, i) => comment(r, c, `${at}file.comments[${i}]`));
  // The web app writes no marks and no base: checkpoints are versions, and anchors are placed from their origin.
  if (r.list(file, "marks", `${at}file.`).length > 0) {
    r.bad(`${at}file.marks`, "must be empty", null);
  }
  if (file.base !== undefined) {
    r.bad(`${at}file.base`, "must be absent", null);
  }
  const spots = Object.fromEntries(
    Object.entries(r.obj(x.spots, `${at}spots`)).map(([id, s]) => {
      const spot = r.obj(s, `${at}spots.${id}`);
      return [
        id,
        {
          n: r.count(spot, "n", `${at}spots.${id}.`),
          line: r.index(spot, "line", `${at}spots.${id}.`),
        },
      ];
    }),
  );
  const out: Doc = {
    id: r.str(x, "id", at),
    name: r.str(x, "name", at),
    text: r.text(x, "text", at),
    file: { comments, marks: [] },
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
  threads(r, comments, out, at);
  return {
    ...out,
    ...(x.served === undefined ? {} : { served: r.str(x, "served", at) }),
    ...(x.saved === undefined ? {} : { saved: r.num(x, "saved", at) }),
    ...(x.images === true ? { images: true } : {}),
    ...(x.auto === true ? { auto: true } : {}),
  };
}

/** A loaded session, and why any file in it was left out. */
export interface Loaded {
  all: Session;
  lost: string[];
}

/** One file, read on its own: a bad one is a fault for that file alone. */
function own(raw: unknown, path: string): Doc | Fault {
  const r = reader();
  const out = doc(r, raw, path);
  return r.fault() ?? out;
}

/**
 * The session from storage or a bundle, its docs carrying their versions; a 400 fault names the first bad field.
 * A file that does not read is left out and said in `lost`, so one bad file does not cost the rest.
 * A name an older build stored untidied is tidied, and numbered when that makes it clash.
 */
export function record(raw: unknown): Loaded | Fault {
  const r = reader();
  const x = r.obj(raw, "record");
  const shape = r.fault();
  if (shape) {
    return shape;
  }
  if (x.v !== 2) {
    return new Fault(400, "record: v must be 2");
  }
  const read = r.list(x, "docs", "").map((d, i) => own(d, `docs[${i}]`));
  const docs = read
    .flatMap((d) => (d instanceof Fault ? [] : [d]))
    .reduce<Doc[]>(
      (out, d) => [
        ...out,
        {
          ...d,
          name: unique(
            out.map((o) => o.name),
            tidy(d.name),
          ),
        },
      ],
      [],
    );
  const spare = x.spare === undefined ? undefined : own(x.spare, "spare");
  const lost = [...read, spare].flatMap((d) => (d instanceof Fault ? [d.message] : []));
  const ids = new Set(docs.map((d) => d.id));
  const front = r.str(x, "front", "");
  const out: Session = {
    v: 2,
    docs,
    // The file in front may be the one left out.
    front: ids.has(front) || lost.length === 0 ? front : (docs[0]?.id ?? ""),
    events: r.list(x, "events", "").map((e, i) => event(r, e, `events[${i}]`)),
    seq: r.num(x, "seq", ""),
    seen: r.num(x, "seen", ""),
    sent: r.num(x, "sent", ""),
    ...(x.secret === undefined ? {} : { secret: r.str(x, "secret", "") }),
    ...(spare === undefined || spare instanceof Fault
      ? {}
      : { spare: { ...spare, name: tidy(spare.name) } }),
  };
  if (ids.size < out.docs.length) {
    r.bad("docs", "must have distinct ids", null);
  }
  // Thread ids are unique in the session, so a reply needs no file name.
  const notes = out.docs.flatMap((d) => d.file.comments.map((c) => c.id));
  if (new Set(notes).size < notes.length) {
    r.bad("comments", "must have distinct ids", null);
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
  for (const key of ["seen", "sent"] as const) {
    if (out[key] > out.seq) {
      r.bad(key, "must be at most seq", null);
    }
  }
  // Acked events are dropped, and the rest keep the order they were made in.
  if (out.events.some((e, i) => e.seq <= Math.max(out.seen, out.events[i - 1]?.seq ?? 0))) {
    r.bad("events", "must have seqs that rise and are above seen", null);
  }
  return r.fault() ?? { all: out, lost };
}
