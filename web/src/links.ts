// File names and links between the files of a session. Pure.

/** A file of the session and a heading slug in it, "" for the top. */
export interface Target {
  path: string;
  hash: string;
}

// A scheme, or a path from the root: never a file of the session.
const OUTSIDE = /^([a-z][a-z0-9+.-]*:|\/)/i;

// Control and invisible format characters (zero widths, bidi marks, soft hyphens) and line breaks: what makes a name read as something else.
const HIDDEN = /[\p{Cc}\p{Cf}\u2028\u2029]/gu;

/** The longest name, in characters. */
export const CAP = 200;

// decodeURIComponent throws on a broken escape; this is its one wrapper.
function decode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/** Where `href`, written in the file named `from`, points; null for the web, the root, or above the top folder. */
export function resolve(from: string, href: string): Target | null {
  const link = href.trim();
  if (OUTSIDE.test(link)) {
    return null;
  }
  const [head = "", ...rest] = link.split("#");
  const file = decode(head.split("?")[0] ?? "");
  const hash = decode(rest.join("#"));
  if (file === null || hash === null) {
    return null;
  }
  if (!file) {
    return { path: from, hash: hash.toLowerCase() };
  }
  const parts: string[] = [];
  for (const part of [...from.split("/").slice(0, -1), ...file.normalize("NFC").split("/")]) {
    if (part === ".." && parts.length === 0) {
      return null;
    }
    if (part === "..") {
      parts.pop();
      continue;
    }
    if (part !== "" && part !== ".") {
      parts.push(part);
    }
  }
  return parts.length > 0 ? { path: parts.join("/"), hash: hash.toLowerCase() } : null;
}

/** The link function `render` takes: a target among `names`, or null. */
export function within(names: string[], from: string): (href: string) => Target | null {
  return (href) => {
    const to = resolve(from, href);
    return to && names.includes(to.path) ? to : null;
  };
}

/** A heading's anchor as GitHub makes it: lower case, punctuation dropped, spaces to hyphens, a repeat numbered. */
export function slug(text: string, seen: Map<string, number>): string {
  const base = text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
  const out = free(base, seen);
  seen.set(out, 0);
  return out;
}

/** `base`, or its next number not yet seen; `seen` counts the numbers given out per base, so a long run of repeats stays fast. */
function free(base: string, seen: Map<string, number>): string {
  if (!seen.has(base)) {
    return base;
  }
  const n = (seen.get(base) ?? 0) + 1;
  seen.set(base, n);
  const next = `${base}-${n}`;
  return seen.has(next) ? free(base, seen) : next;
}

/** `name` with `tag` before its extension, the rest cut so the whole stays within `CAP` characters. */
export function stamp(name: string, tag: string): string {
  const ext = /\.[^./]{1,10}$/.exec(name)?.[0] ?? "";
  const stem = Array.from(name.slice(0, name.length - ext.length));
  return `${stem.slice(0, CAP - ext.length - tag.length).join("")}${tag}${ext}`;
}

/** `name`, or the first of `plan-2.md`, `plan-3.md` … that is not in `names`. */
export function unique(names: string[], name: string, n = 1): string {
  const next = n === 1 ? name : stamp(name, `-${n}`);
  return names.includes(next) ? unique(names, name, n + 1) : next;
}

/** A name safe to show and to resolve against: a relative path with no hidden characters and no empty, `.` or `..` parts. */
export function tidy(name: string): string {
  const path = stamp(name.normalize("NFC").replace(HIDDEN, ""), "")
    .split(/[/\\]/)
    .map((part) => part.trim())
    .filter((part) => part !== "" && part !== "." && part !== "..")
    .join("/");
  return path || "untitled.md";
}

/** Raw fault text as a note shows it: a capital first and a full stop last. */
export function sentence(text: string): string {
  const out = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?…]$/.test(out) || out === "" ? out : `${out}.`;
}

/** A name cut in the middle for a note, so a long one does not fill the line. */
export function short(name: string): string {
  const chars = Array.from(name);
  if (chars.length <= 60) {
    return name;
  }
  return `${chars.slice(0, 28).join("")}…${chars.slice(-28).join("")}`;
}
