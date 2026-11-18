import markdown from "markdown-it";
import type { Token } from "markdown-it";
import { slug, type Target } from "./links.ts";

/** Turns a fenced block's body into html; reserved for live blocks, its output is trusted. */
export type View = (body: string, line: number) => string;

export interface Opts {
  images?: boolean;
  views?: Record<string, View>;
  // A relative href to a file of the session, or null when it is not in it.
  link?: (href: string) => Target | null;
}

export interface Meta {
  title: string | null;
  pictures: boolean;
}

// html: false escapes every raw tag in the source, so the output only holds tags markdown-it writes itself.
const md = markdown({ html: false, linkify: false });

const WEB = /^https:/i;

// The texts read last, about one per file, so coming back to a file does not parse it again.
const metas = new Map<string, Meta>();
// Raster only: an svg can carry script, and no other data url is ever wanted.
const INLINE = /^data:image\/(png|jpeg|gif|webp);base64,/i;

md.validateLink = (url) =>
  /^(https?:|mailto:|#|\/|\.|[^:]*$)/i.test(url.trim()) || INLINE.test(url.trim());

md.core.ruler.push("lines", (state) => {
  for (const token of state.tokens) {
    if (token.map && token.nesting >= 0 && token.block && token.type !== "inline") {
      token.attrSet("data-line", String(token.map[0] + 1));
    }
  }
});

/** The plain words of a heading's inline token. */
function words(token: Token | undefined): string {
  return (token?.children ?? [])
    .filter((t) => t.type === "text" || t.type === "code_inline")
    .map((t) => t.content)
    .join("")
    .trim();
}

md.core.ruler.push("slugs", (state) => {
  const seen = new Map<string, number>();
  state.tokens.forEach((token, i) => {
    if (token.type === "heading_open") {
      token.attrSet("data-slug", slug(words(state.tokens[i + 1]), seen));
    }
  });
});

md.core.ruler.push("tasks", (state) => {
  state.tokens.forEach((token, i) => {
    const item = state.tokens[i - 2]?.type === "list_item_open";
    const first = token.children?.[0];
    if (token.type !== "inline" || !item || first?.type !== "text") {
      return;
    }
    const mark = /^\[([ xX])\] /.exec(first.content);
    if (!mark) {
      return;
    }
    first.content = first.content.slice(4);
    const box = new state.Token("html_inline", "", 0);
    box.content =
      mark[1] === " "
        ? '<input type="checkbox" disabled> '
        : '<input type="checkbox" disabled checked> ';
    token.children?.unshift(box);
  });
});

// The stock fence puts attributes on <code>, but the line belongs on the <pre> block.
const fence = md.renderer.rules.fence;
md.renderer.rules.fence = (tokens, i, opts, env, self) => {
  const line = tokens[i]?.attrGet("data-line");
  tokens[i]?.attrs?.splice(0);
  const out = fence?.(tokens, i, opts, env, self) ?? "";
  return out.replace("<pre>", `<pre data-line="${line}">`);
};

md.renderer.rules.link_open = (tokens, i, opts, _env, self) => {
  const token = tokens[i];
  if (token && /^(https?:)?\/\//i.test(String(token.attrGet("href") ?? ""))) {
    token.attrSet("target", "_blank");
    token.attrSet("rel", "noopener noreferrer");
  }
  return self.renderToken(tokens, i, opts);
};

/** How many lines a leading front matter block takes, its fences included; 0 when there is none. */
export function matter(text: string): number {
  const lines = text.replace(/^﻿/, "").split("\n");
  if (lines[0]?.trimEnd() !== "---") {
    return 0;
  }
  return lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)$/.test(l.trimEnd())) + 1;
}

/** Blanks a leading front matter block, keeping the line count so later line numbers stay true. */
function strip(text: string): string {
  const end = matter(text);
  return text
    .replace(/^﻿/, "")
    .split("\n")
    .map((l, i) => (i < end ? "" : l))
    .join("\n");
}

function replace(token: Token, html: string): void {
  token.type = token.block ? "html_block" : "html_inline";
  token.content = html;
  token.children = null;
}

function view(token: Token, views: Record<string, View>): void {
  const info = token.info.trim().split(/\s+/)[0] ?? "";
  const fn = Object.hasOwn(views, info) ? views[info] : undefined;
  if (token.type !== "fence" || !fn) {
    return;
  }
  const line = (token.map?.[0] ?? 0) + 1;
  replace(token, `<div data-line="${line}">${fn(token.content, line)}</div>\n`);
}

function picture(token: Token, images: boolean): void {
  if (token.type !== "image") {
    return;
  }
  const src = String(token.attrGet("src") ?? "");
  if (INLINE.test(src) || (images && WEB.test(src))) {
    return;
  }
  replace(token, `<span class="mt-image">${md.utils.escapeHtml(token.content || "image")}</span>`);
}

// A scheme or another host is the web; anything else is a file of the session, or nothing (a path from the root included).
const AWAY = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

/** A link to a file of the session gets the file and heading; one to a file not in it becomes muted text. */
function connect(list: Token[], i: number, link: (href: string) => Target | null): void {
  const token = list[i];
  const href = String(token?.attrGet("href") ?? "");
  if (!token || token.type !== "link_open" || AWAY.test(href.trim())) {
    return;
  }
  const to = link(href);
  if (to) {
    // The file's own href would open a missing page in a new tab; the app switches files on a click instead.
    token.attrSet("href", `#${to.hash}`);
    token.attrSet("data-file", to.path);
    token.attrSet("data-hash", to.hash);
    return;
  }
  token.tag = "span";
  token.attrs = [
    ["class", "mt-miss"],
    ["title", "not in this session"],
  ];
  const end = list.slice(i).find((t) => t.type === "link_close");
  if (end) {
    end.tag = "span";
  }
}

/** Safe html for markdown; each block carries its 1-based source line as `data-line`. */
export function render(text: string, opts: Opts = {}): string {
  const tokens = md.parse(strip(text), {});
  for (const token of tokens) {
    view(token, opts.views ?? {});
    const list = token.children ?? [];
    list.forEach((child, i) => {
      picture(child, opts.images ?? false);
      if (opts.link) {
        connect(list, i, opts.link);
      }
    });
  }
  return md.renderer.render(tokens, md.options, {});
}

/** The first heading and whether the text shows remote pictures; kept per text. */
export function meta(text: string): Meta {
  const hit = metas.get(text);
  if (hit) {
    return hit;
  }
  const out = scan(text);
  metas.set(text, out);
  if (metas.size > 20) {
    metas.delete(metas.keys().next().value ?? "");
  }
  return out;
}

function scan(text: string): Meta {
  const tokens = md.parse(strip(text), {});
  const at = tokens.findIndex((t) => t.type === "heading_open");
  const title = at < 0 ? "" : words(tokens[at + 1]);
  const pictures = tokens.some((t) =>
    t.children?.some((c) => c.type === "image" && WEB.test(String(c.attrGet("src") ?? ""))),
  );
  return { title: title || null, pictures };
}

/** The name a paste opens under: its first heading, a slash in it kept from making folders, or untitled. */
export function named(text: string): string {
  const title = meta(text).title;
  return title ? `${title.replace(/[/\\]/g, "-")}.md` : "untitled.md";
}
