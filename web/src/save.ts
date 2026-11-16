export function download(name: string, body: string, type: string): void {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Revoking in the same task can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Browsers propose `document.title` as the PDF's filename.
 * With `html`, that page is printed in place of the screen, for a version that is not on screen or text the editor shows only in part.
 */
export function print(title: string, html?: string): void {
  const before = document.title;
  const sheet = document.createElement("div");
  sheet.className = "mt-doc mt-sheet";
  // Safe because the html comes from render(), which escapes all raw html from the source.
  sheet.innerHTML = html ?? "";
  if (html !== undefined) {
    document.body.append(sheet);
  }
  document.title = title;
  window.addEventListener(
    "afterprint",
    () => {
      document.title = before;
      sheet.remove();
    },
    { once: true },
  );
  window.print();
}
