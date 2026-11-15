import { useMemo } from "preact/hooks";
import { render } from "./render.ts";
import type { Sheet } from "./wire.ts";

export function Page({ doc, open }: { doc: Sheet | null; open: () => void }) {
  const html = useMemo(
    () => (doc ? render(doc.text, { images: doc.images }) : ""),
    [doc?.text, doc?.images],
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
