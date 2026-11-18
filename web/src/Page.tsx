import { useMemo } from "preact/hooks";
import { within } from "./links.ts";
import { render } from "./render.ts";
import type { Doc } from "./wire.ts";

interface Props {
  doc: Doc | null;
  // Every file name in the session, so links between them work.
  names: string[];
  open: () => void;
}

/** A file's page as last drawn, and what it was drawn from. */
interface Drawn {
  text: string;
  images: boolean;
  links: string;
  html: string;
}

// One page per file, at most 20 as the session holds, so coming back to a file does not render it again.
const pages = new Map<string, Drawn>();

function draw(doc: Doc, names: string[]): string {
  const links = [doc.name, ...names].join("\n");
  const images = doc.images ?? false;
  const hit = pages.get(doc.id);
  if (hit && hit.text === doc.text && hit.images === images && hit.links === links) {
    return hit.html;
  }
  const html = render(doc.text, { images, link: within(names, doc.name) });
  pages.set(doc.id, { text: doc.text, images, links, html });
  if (pages.size > 20) {
    pages.delete(pages.keys().next().value ?? "");
  }
  return html;
}

export function Page({ doc, names, open }: Props) {
  const html = useMemo(
    () => (doc ? draw(doc, names) : ""),
    [doc?.text, doc?.images, doc?.name, names.join("\n")],
  );
  if (!doc) {
    return (
      <main class="mt-empty">
        <h1>Paste, drop or open a markdown file</h1>
        <button type="button" class="mt-chip" onClick={open} aria-keyshortcuts="o">
          Open file
        </button>
      </main>
    );
  }
  // Safe because render() escapes all raw html from the source and allows only safe link schemes.
  return <main class="mt-doc" dangerouslySetInnerHTML={{ __html: html }} />;
}
