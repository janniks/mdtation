import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { within } from "./links.ts";
import { meta, render } from "./render.ts";

const tour = readFileSync(new URL("../../test/tour.md", import.meta.url), "utf8");
const lines = tour.split("\n");
const html = render(tour);

/** Every opening tag of `name` with its data-line, or null when it has none. */
function tags(out: string, name: string): (number | null)[] {
  return [...out.matchAll(new RegExp(`<${name}(\\s[^>]*)?>`, "g"))].map((m) => {
    const line = /data-line="(\d+)"/.exec(m[1] ?? "");
    return line ? Number(line[1]) : null;
  });
}

const blocks: [string, RegExp][] = [
  ["h1", /^# /],
  ["h2", /^## /],
  ["h3", /^### /],
  ["p", /\S/],
  ["ol", /^1\. /],
  ["ul", /^\s*- /],
  ["li", /^\s*(- |\d\. )/],
  ["blockquote", /^> /],
  ["table", /^\| /],
  ["pre", /^```/],
  ["hr", /^---$/],
];

for (const [name, source] of blocks) {
  test(`every ${name} in the tour points at its source line`, () => {
    const found = tags(html, name);
    assert.ok(found.length > 0, `no ${name} rendered`);
    for (const line of found) {
      assert.ok(line !== null, `${name} without data-line`);
      assert.match(lines[line - 1] ?? "", source, `${name} at line ${line}`);
    }
  });
}

test("front matter is not rendered and keeps later line numbers right", () => {
  assert.doesNotMatch(html, /tags: a, b/);
  assert.deepEqual(tags(html, "h1"), [6]);
});

test("task items render as disabled checkboxes, checked when marked", () => {
  assert.match(html, /<input type="checkbox" disabled>\s*open task/);
  assert.match(html, /<input type="checkbox" disabled checked>\s*done task/);
});

const links: [string, string, string][] = [
  [
    "a web link opens in a new tab without an opener",
    "[a](https://x.dev)",
    '<a href="https://x.dev" target="_blank" rel="noopener noreferrer">a</a>',
  ],
  ["a fragment link stays in the page", "[a](#part)", '<a href="#part">a</a>'],
  ["a relative link stays in the page", "[a](./other.md)", '<a href="./other.md">a</a>'],
  ["a mail link stays in the page", "[a](mailto:me@x.dev)", '<a href="mailto:me@x.dev">a</a>'],
];

for (const [label, text, want] of links) {
  test(label, () => {
    assert.ok(render(text).includes(want), render(text));
  });
}

test("a task mark inside inline code stays code, not a checkbox", () => {
  const out = render("- `[x] foo` bar");
  assert.doesNotMatch(out, /checkbox/);
  assert.match(out, /<code>\[x\] foo<\/code> bar/);
});

const fronts: [string, string][] = [
  ["CRLF line ends", "---\r\ntitle: x\r\n---\r\n\r\n# Real\r\n"],
  ["a leading byte order mark", "\uFEFF---\ntitle: x\n---\n\n# Real\n"],
  ["a fence with trailing spaces", "--- \ntitle: x\n---  \n\n# Real\n"],
];

for (const [label, text] of fronts) {
  test(`front matter with ${label} is hidden and not the title`, () => {
    const out = render(text);
    assert.doesNotMatch(out, /title: x/);
    assert.match(out, /<h1 data-line="5" data-slug="real">Real<\/h1>/);
    assert.equal(meta(text).title, "Real");
  });
}

const attack = [
  "<script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  '<iframe src="https://evil.example"></iframe>',
  '<a href="javascript:alert(1)">raw</a>',
  "[js](javascript:alert(1))",
  "[js upper](JAVASCRIPT:alert(1))",
  "[js entity](&#106;avascript:alert(1))",
  "[data](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)",
  "[vb](vbscript:msgbox(1))",
  "![img](javascript:alert(1))",
  "![vector](data:image/svg+xml;base64,PHN2Zy8+)",
  '<div onclick="alert(1)">x</div>',
  "<svg onload=alert(1)>",
  "<style>body{display:none}</style>",
].join("\n\n");

test("nothing executable survives from hostile markdown", () => {
  const out = render(attack);
  const all = [...out.matchAll(/<[a-z][^>]*>/gi)].map((m) => m[0]);
  for (const tag of all) {
    assert.doesNotMatch(tag, /^<(script|iframe|img|svg|style|div|object|embed)\b/i, tag);
    assert.doesNotMatch(tag, /\son\w+=/i, tag);
    assert.doesNotMatch(tag, /(href|src)="\s*(javascript|vbscript|data):/i, tag);
  }
});

test("an image carried inside the document shows without asking", () => {
  assert.match(
    render("![pixel](data:image/png;base64,iVBORw0KGgo=)"),
    /<img src="data:image\/png;base64,iVBORw0KGgo=" alt="pixel">/,
  );
});

test("hostile raw html shows as text", () => {
  assert.match(render("<script>alert(1)</script>"), /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

const titles: [string, string, string | null][] = [
  ["the first heading of any level", "intro\n\n## Second\n\n# First", "Second"],
  ["a heading after front matter", tour, "mdtation tour"],
  ["no heading", "just text", null],
  ["inline marks stripped", "# A **bold** `plan`", "A bold plan"],
  ["a code comment that only looks like a heading", "```sh\n# not this\n```\n\n# This", "This"],
];

for (const [label, text, want] of titles) {
  test(`the title comes from ${label}`, () => {
    assert.equal(meta(text).title, want);
  });
}

const shots: [string, string, boolean, RegExp][] = [
  [
    "a remote image stays its alt text by default",
    "![chart](https://example.com/a.png)",
    false,
    /<span class="mt-image">chart<\/span>/,
  ],
  [
    "markup in the alt text of a blocked image stays text",
    "![<b>x</b>](https://example.com/a.png)",
    false,
    /<span class="mt-image">&lt;b&gt;x&lt;\/b&gt;<\/span>/,
  ],
  [
    "a protocol-relative link opens in a new tab like any outside link",
    "[e](//x.dev)",
    false,
    /<a href="\/\/x.dev" target="_blank" rel="noopener noreferrer">/,
  ],
  [
    "a remote image loads once allowed",
    "![chart](https://example.com/a.png)",
    true,
    /<img src="https:\/\/example.com\/a.png" alt="chart">/,
  ],
  [
    "an image without alt text shows a word",
    "![](https://example.com/a.png)",
    false,
    /<span class="mt-image">image<\/span>/,
  ],
  [
    "a plain http image stays its alt text even allowed",
    "![chart](http://example.com/a.png)",
    true,
    /<span class="mt-image">chart<\/span>/,
  ],
  [
    "a relative image stays its alt text even allowed",
    "![chart](./a.png)",
    true,
    /<span class="mt-image">chart<\/span>/,
  ],
  [
    "a script image is never a source, even allowed",
    "![x](javascript:alert(1))",
    true,
    /^<p data-line="1">!\[x\]\(javascript:alert\(1\)\)<\/p>/,
  ],
];

for (const [label, text, images, want] of shots) {
  test(label, () => {
    const out = render(text, { images });
    assert.match(out, want);
    if (!/<img/.test(want.source)) {
      assert.doesNotMatch(out, /<img/);
    }
  });
}

test("a fence with a matching view is handed to it with its body and line", () => {
  const out = render("intro\n\n```chart\na b\n```\n", {
    views: { chart: (body, line) => `<b>${line}:${body.trim()}</b>` },
  });
  assert.match(out, /<div data-line="3"><b>3:a b<\/b><\/div>/);
});

for (const info of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
  test(`a fence named ${info} with no such view stays an escaped code block`, () => {
    const out = render(`\`\`\`${info}\n<b>x</b>\n\`\`\``, { views: {} });
    assert.match(
      out,
      /<pre data-line="1"><code class="language-[^"]+">&lt;b&gt;x&lt;\/b&gt;\n<\/code><\/pre>/,
    );
    assert.doesNotMatch(out, /<b>/);
  });
}

test("a fence without a view stays a code block", () => {
  assert.match(
    render("```ts\nx\n```", { views: { chart: () => "no" } }),
    /<pre data-line="1"><code class="language-ts">x\n<\/code><\/pre>/,
  );
});

const found: [string, string, boolean][] = [
  ["an inline image", "text ![a](https://x.dev/a.png)", true],
  ["an image in a list", "- ![a](https://x.dev/b.png)", true],
  ["only a relative image", "![a](b.png)", false],
  ["only a plain http image", "![a](http://x.dev/b.png)", false],
  ["only links", "[a](https://x.dev)", false],
  ["an image inside code", "`![a](b.png)`", false],
];

for (const [label, text, want] of found) {
  test(`meta sees ${label} as ${want ? "a loadable image" : "no loadable image"}`, () => {
    assert.equal(meta(text).pictures, want);
  });
}

const link = within(["plan.md", "dir/other.md"], "plan.md");

const files: [string, string, string][] = [
  [
    "a link to a file of the session carries the file and the heading",
    "[a](dir/other.md#Usage)",
    '<a href="#usage" data-file="dir/other.md" data-hash="usage">a</a>',
  ],
  [
    "a heading link in the same file carries the file it is in",
    "[a](#top)",
    '<a href="#top" data-file="plan.md" data-hash="top">a</a>',
  ],
  [
    "a link to a file that is not in the session is muted text with no href",
    "[gone](missing.md)",
    '<span class="mt-miss" title="not in this session">gone</span>',
  ],
  [
    "a link from the root is muted text too",
    "[x](/abs.md)",
    '<span class="mt-miss" title="not in this session">x</span>',
  ],
  [
    "a web link is left as it was",
    "[a](https://x.dev)",
    '<a href="https://x.dev" target="_blank" rel="noopener noreferrer">a</a>',
  ],
];

for (const [label, text, want] of files) {
  test(label, () => {
    assert.ok(render(text, { link }).includes(want), render(text, { link }));
  });
}

test("a muted link keeps its inner marks and closes as a span", () => {
  assert.match(
    render("[**bold** link](nope.md) after", { link }),
    /<span class="mt-miss" title="not in this session"><strong>bold<\/strong> link<\/span> after/,
  );
});

test("a file name is escaped in its attribute", () => {
  const odd = within(['a"b<c>.md'], "plan.md");
  assert.match(render("[x](a%22b%3Cc%3E.md)", { link: odd }), /data-file="a&quot;b&lt;c&gt;.md"/);
});

test("headings carry their slug, a repeat numbered", () => {
  const out = render("# Usage\n\n## Usage\n\n### What's `new`?\n");
  assert.deepEqual(
    [...out.matchAll(/data-slug="([^"]*)"/g)].map((m) => m[1]),
    ["usage", "usage-1", "whats-new"],
  );
});

test("nothing executable survives from hostile markdown with the link option on", () => {
  const out = render(`${attack}\n\n[a](javascript:alert(1))\n\n[b](x.md#"><script>)`, {
    link: within(["x.md"], "plan.md"),
  });
  const all = [...out.matchAll(/<[a-z][^>]*>/gi)].map((m) => m[0]);
  for (const tag of all) {
    assert.doesNotMatch(tag, /^<(script|iframe|img|svg|style|div|object|embed)\b/i, tag);
    assert.doesNotMatch(tag, /\son\w+=/i, tag);
    assert.doesNotMatch(tag, /(href|src)="\s*(javascript|vbscript|data):/i, tag);
  }
});
