// Files coming in by drop, picker or paste: which to take, and what to say about the rest.
import { apply, FILES, LIMIT } from "./apply.ts";
import { short, tidy } from "./links.ts";
import { meta } from "./render.ts";
import { Fault, type Ctx, type Session } from "./wire.ts";

/** A file found by the picker or a drop; `file` is a fault when it could not be reached. */
export interface Picked {
  name: string;
  file: Blob | Fault;
}

export interface Ready {
  name: string;
  file: Blob;
}

export interface Found {
  name: string;
  text: string;
}

const TEXT = /\.(md|markdown|mdown|mkd|txt)$/i;

/** Whether text holds a NUL or bytes the decoder could not read: what a picture or an archive named `.md` turns into. */
function binary(text: string): boolean {
  return text.includes("\u0000") || text.includes("\ufffd");
}

/** One sentence naming the file when there is one, counting them when there are more. */
function say(
  names: string[],
  one: (name: string) => string,
  many: (n: number) => string,
): string[] {
  const [first] = names;
  if (first === undefined) {
    return [];
  }
  return [names.length === 1 ? one(first) : many(names.length)];
}

/** The name a paste opens under: its first heading, a slash in it kept from making folders, or untitled. */
export function named(text: string): string {
  const title = meta(text).title;
  return title ? `${title.replace(/[/\\]/g, "-")}.md` : "untitled.md";
}

/** Which files to read: text files under the size cap, as many as `room` allows, and a note for the rest. */
export function choose(list: Picked[], room: number): { take: Ready[]; notes: string[] } {
  const lost = list.flatMap((p) =>
    p.file instanceof Fault ? [`${short(p.name)}: ${p.file.message}`] : [],
  );
  const ready = list.flatMap((p) =>
    p.file instanceof Fault ? [] : [{ name: p.name, file: p.file }],
  );
  const text = ready.filter((p) => TEXT.test(p.name) || p.file.type.startsWith("text/"));
  const other = ready.filter((p) => !text.includes(p)).map((p) => p.name);
  const big = text.filter((p) => p.file.size > LIMIT);
  const fit = text.filter((p) => p.file.size <= LIMIT);
  const take = fit.slice(0, Math.max(room, 0));
  const over = fit.length - take.length;
  return {
    take,
    notes: [
      ...say(
        lost,
        (line) => `Could not read ${line}.`,
        (n) => `Could not read ${n} files.`,
      ),
      ...say(
        other,
        (name) => `${short(name)} is not a markdown or text file.`,
        (n) => `${n} files are not markdown or text, so they stay out.`,
      ),
      ...say(
        big.map((p) => p.name),
        (name) => `${short(name)} is over ${LIMIT / 1000} kB, the most that opens here.`,
        (n) => `${n} files are over ${LIMIT / 1000} kB, the most that opens here.`,
      ),
      ...(over > 0
        ? [
            `A session holds at most ${FILES} files, so ${over} ${over === 1 ? "stays" : "stay"} out.`,
          ]
        : []),
    ],
  };
}

interface Tally {
  all: Session;
  empty: string[];
  moved: [string, string][];
  faults: string[];
}

/** Opens each file through `apply`, in order, the first in front, and says what was empty, renamed or refused. */
export function admit(all: Session, found: Found[], ctx: Ctx): { all: Session; notes: string[] } {
  const out = found.reduce<Tally>(
    (tally, f) => {
      if (!f.text.trim()) {
        return { ...tally, empty: [...tally.empty, f.name] };
      }
      const next = apply(tally.all, "", { op: "open", name: f.name, text: f.text }, ctx);
      if (next instanceof Fault) {
        return { ...tally, faults: [...tally.faults, f.name] };
      }
      const asked = tidy(f.name);
      const made = next.all.docs.at(-1)?.name ?? asked;
      const moved: [string, string][] = made === asked ? [] : [[asked, made]];
      return { ...tally, all: next.all, moved: [...tally.moved, ...moved] };
    },
    { all, empty: [], moved: [], faults: [] },
  );
  // The first file opened comes to the front: for a folder, the top of its list.
  const first = out.all.docs[all.docs.length];
  const shown = first ? apply(out.all, first.id, { op: "front" }, ctx) : null;
  return {
    all: shown && !(shown instanceof Fault) ? shown.all : out.all,
    notes: [
      ...say(
        out.empty,
        (name) => `${short(name)} is empty, so it stays out.`,
        (n) => `${n} files are empty, so they stay out.`,
      ),
      ...say(
        out.moved.map(
          ([asked, made]) => `${short(asked)} is open already, so this one is ${short(made)}.`,
        ),
        (line) => line,
        (n) => `${n} names were taken, so those files got a number.`,
      ),
      ...say(
        out.faults,
        (name) => `${short(name)} stays out: a session holds at most ${FILES} files.`,
        (n) => `${n} files stay out: a session holds at most ${FILES} files.`,
      ),
    ],
  };
}

/** What the browser hands out for a dropped file or folder; plain, so a test can make one. */
export interface Entry {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
  file?(ok: (file: Blob) => void, fail: (err: Error) => void): void;
  createReader?(): Reader;
}

interface Reader {
  readEntries(ok: (list: Entry[]) => void, fail: (err: Error) => void): void;
}

function read(entry: Entry): Promise<Blob | Fault> {
  return new Promise((done) => {
    if (!entry.file) {
      done(new Fault(422, "not a file"));
      return;
    }
    entry.file(done, (err) => done(new Fault(422, err.message)));
  });
}

function batch(reader: Reader): Promise<Entry[] | Fault> {
  return new Promise((done) =>
    reader.readEntries(done, (err) => done(new Fault(422, err.message))),
  );
}

// A reader hands out its entries in batches, until an empty one.
async function entries(reader: Reader, got: Entry[]): Promise<Entry[] | Fault> {
  const next = await batch(reader);
  if (next instanceof Fault) {
    return next;
  }
  if (next.length === 0) {
    return got;
  }
  return entries(reader, [...got, ...next]);
}

/** The markdown and text files in a folder, named by their path below `prefix`. */
async function inside(dir: Entry, prefix: string): Promise<Picked[]> {
  const list = dir.createReader ? await entries(dir.createReader(), []) : [];
  if (list instanceof Fault) {
    return [{ name: prefix || `${dir.name}/`, file: list }];
  }
  const nested = await Promise.all(list.map((e) => below(e, prefix)));
  return nested.flat();
}

/** The files under an entry in a folder; hidden entries, `node_modules` and files that are not markdown or text are skipped. */
async function below(entry: Entry, prefix: string): Promise<Picked[]> {
  if (entry.name.startsWith(".") || entry.name === "node_modules") {
    return [];
  }
  if (entry.isDirectory) {
    return inside(entry, `${prefix}${entry.name}/`);
  }
  if (entry.isFile && TEXT.test(entry.name)) {
    return [{ name: `${prefix}${entry.name}`, file: await read(entry) }];
  }
  return [];
}

/**
 * Every file in what was dropped, sorted by name.
 * A folder dropped alone names its files by their path inside it; dropped beside others, it keeps its own name.
 * A file dropped on its own is kept whatever its name, so `choose` can say why it stays out.
 */
export async function walk(dropped: Entry[]): Promise<Picked[]> {
  const found = await Promise.all(
    dropped.map(async (e) => {
      if (e.isDirectory) {
        return inside(e, dropped.length > 1 ? `${e.name}/` : "");
      }
      return [{ name: e.name, file: await read(e) }];
    }),
  );
  return found.flat().toSorted((a, b) => a.name.localeCompare(b.name));
}

/** The text of each file, and a note for any that could not be read. */
export async function texts(take: Ready[]): Promise<{ found: Found[]; notes: string[] }> {
  const read = await Promise.all(
    take.map((p) =>
      p.file
        .text()
        .then((text) => (binary(text) ? new Fault(415, "it is not text") : text))
        .catch((err: unknown) => new Fault(422, String(err))),
    ),
  );
  const found = take.flatMap((p, i) => {
    const text = read[i];
    return text === undefined || text instanceof Fault ? [] : [{ name: p.name, text }];
  });
  const lost = take.flatMap((p, i) => {
    const text = read[i];
    return text instanceof Fault ? [`${short(p.name)}: ${text.message}`] : [];
  });
  return {
    found,
    notes: say(
      lost,
      (line) => `Could not read ${line}.`,
      (n) => `Could not read ${n} files.`,
    ),
  };
}
