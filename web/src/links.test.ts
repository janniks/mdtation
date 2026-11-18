import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CAP,
  resolve,
  sentence,
  short,
  slug,
  stamp,
  tidy,
  unique,
  within,
  type Target,
} from "./links.ts";

const links: [string, string, string, Target | null][] = [
  ["a bare name", "plan.md", "other.md", { path: "other.md", hash: "" }],
  ["a dot slash name", "plan.md", "./other.md", { path: "other.md", hash: "" }],
  ["a name in a folder", "plan.md", "dir/other.md", { path: "dir/other.md", hash: "" }],
  ["a name one folder up", "dir/b.md", "../a.md", { path: "a.md", hash: "" }],
  ["a sibling in the same folder", "dir/b.md", "c.md", { path: "dir/c.md", hash: "" }],
  ["a name with a heading", "plan.md", "other.md#h", { path: "other.md", hash: "h" }],
  ["a heading in capitals", "plan.md", "other.md#Usage", { path: "other.md", hash: "usage" }],
  ["a heading alone", "dir/b.md", "#h", { path: "dir/b.md", hash: "h" }],
  ["an encoded space", "plan.md", "my%20notes.md", { path: "my notes.md", hash: "" }],
  ["a query", "plan.md", "other.md?raw=1#h", { path: "other.md", hash: "h" }],
  ["a web link", "plan.md", "https://x.dev/a.md", null],
  ["a mail link", "plan.md", "mailto:me@x.dev", null],
  ["a protocol relative link", "plan.md", "//x.dev/a.md", null],
  ["a link from the root", "plan.md", "/a.md", null],
  ["a link above the root", "dir/b.md", "../../a.md", null],
  ["a broken escape", "plan.md", "a%E0%A4.md", null],
  ["a name in decomposed form", "plan.md", "cafe\u0301.md", { path: "caf\u00e9.md", hash: "" }],
];

for (const [label, from, href, want] of links) {
  test(`resolve reads ${label} as ${want ? want.path : "no file"}`, () => {
    assert.deepEqual(resolve(from, href), want);
  });
}

const slugs: [string, string[], string[]][] = [
  ["plain words", ["Getting started"], ["getting-started"]],
  ["punctuation", ["What's new? (v2.0)"], ["whats-new-v20"]],
  ["a hyphen and an underscore", ["a-b_c"], ["a-b_c"]],
  ["repeats", ["Usage", "Usage", "Usage"], ["usage", "usage-1", "usage-2"]],
  ["a repeat whose number is taken", ["a-1", "a", "a"], ["a-1", "a", "a-2"]],
  ["an empty heading", [""], [""]],
  ["non-Latin letters", ["Über Größe 日本語"], ["über-größe-日本語"]],
];

for (const [label, texts, want] of slugs) {
  test(`slug of ${label} is ${want.join(", ")}`, () => {
    const seen = new Map<string, number>();
    assert.deepEqual(
      texts.map((t) => slug(t, seen)),
      want,
    );
  });
}

test("slug stays fast for twenty thousand repeated headings", () => {
  const seen = new Map<string, number>();
  const start = performance.now();
  const out = Array.from({ length: 20_000 }, () => slug("a", seen));
  assert.equal(out.at(-1), "a-19999");
  assert.ok(performance.now() - start < 500);
});

const names: [string, string[], string, string][] = [
  ["a free name", [], "plan.md", "plan.md"],
  ["a taken name", ["plan.md"], "plan.md", "plan-2.md"],
  ["a name taken twice", ["plan.md", "plan-2.md"], "plan.md", "plan-3.md"],
  ["a taken name in a folder", ["notes/api.md"], "notes/api.md", "notes/api-2.md"],
  ["a taken name with no extension", ["notes"], "notes", "notes-2"],
  [
    "a taken name of the longest length",
    [`${"a".repeat(197)}.md`],
    `${"a".repeat(197)}.md`,
    `${"a".repeat(195)}-2.md`,
  ],
];

for (const [label, taken, name, want] of names) {
  test(`unique gives ${want} for ${label}`, () => {
    assert.equal(unique(taken, name), want);
  });
}

const tidies: [string, string, string][] = [
  ["a plain name", "plan.md", "plan.md"],
  ["a path", "notes/api.md", "notes/api.md"],
  ["a leading slash", "/etc/passwd", "etc/passwd"],
  ["dot dot segments", "../../a.md", "a.md"],
  ["a dot segment and doubled slashes", "./a//b.md", "a/b.md"],
  ["a backslash path", "dir\\b.md", "dir/b.md"],
  ["control characters", "pl\u0000an\u001b.md", "plan.md"],
  ["a bidi override", "evil\u202Edm.exe", "evildm.exe"],
  ["spaces around parts", " notes / a.md ", "notes/a.md"],
  ["nothing left", "../", "untitled.md"],
  ["a very long name", "a".repeat(300), "a".repeat(200)],
  ["a very long name with an extension", `${"a".repeat(300)}.md`, `${"a".repeat(197)}.md`],
  ["a long name of emoji", "\u{1F600}".repeat(300), "\u{1F600}".repeat(200)],
  ["a zero width space", "a\u200bb.md", "ab.md"],
  ["a soft hyphen and an Arabic mark", "a\u00adb\u061c.md", "ab.md"],
  ["a byte order mark", "\ufeffplan.md", "plan.md"],
  ["a decomposed accent", "cafe\u0301.md", "caf\u00e9.md"],
];

for (const [label, name, want] of tidies) {
  test(`tidy turns ${label} into ${want.length > 40 ? "a name of at most 200 characters" : want}`, () => {
    assert.equal(tidy(name), want);
    assert.equal(tidy(want), want);
  });
}

test("within finds a link to a file of the session and misses one that is not", () => {
  const link = within(["plan.md", "dir/other.md"], "dir/b.md");
  assert.deepEqual(link("other.md#Usage"), { path: "dir/other.md", hash: "usage" });
  assert.deepEqual(link("../plan.md"), { path: "plan.md", hash: "" });
  assert.equal(link("missing.md"), null);
  assert.equal(link("#top"), null);
});

const stamps: [string, string, string, string][] = [
  ["a name with an extension", "plan.md", "-v3", "plan-v3.md"],
  ["a name with no extension", "notes", "-v3", "notes-v3"],
  ["a name in a folder", "dir/plan.md", "-2", "dir/plan-2.md"],
  ["a dotted folder", "v1.2/notes", "-2", "v1.2/notes-2"],
  ["a name of the longest length", `${"a".repeat(197)}.md`, "-v12", `${"a".repeat(193)}-v12.md`],
];

for (const [label, name, tag, want] of stamps) {
  test(`stamp puts the tag before the extension of ${label}`, () => {
    assert.equal(stamp(name, tag), want);
    assert.ok(Array.from(stamp(name, tag)).length <= CAP);
  });
}

test("short leaves a short name alone and cuts a long one in the middle", () => {
  assert.equal(short("plan.md"), "plan.md");
  const cut = short(`${"a".repeat(100)}/${"b".repeat(100)}.md`);
  assert.ok(cut.length <= 60, cut);
  assert.ok(cut.startsWith("aaa") && cut.endsWith("bb.md"), cut);
  assert.match(cut, /…/);
});

const sentences: [string, string][] = [
  ["nothing to undo", "Nothing to undo."],
  ["storage: this browser offers no IndexedDB", "Storage: this browser offers no IndexedDB."],
  ["Thread archived.", "Thread archived."],
  ["Why?", "Why?"],
  ["", ""],
];

for (const [raw, want] of sentences) {
  test(`sentence shows "${raw}" as "${want}"`, () => {
    assert.equal(sentence(raw), want);
  });
}
