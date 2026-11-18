// The pure part of the tab strip.

/** Where a key moves focus among `count` tabs from `at`, round at the ends; null for any other key. */
export function roam(key: string, at: number, count: number): number | null {
  if (count === 0) {
    return null;
  }
  switch (key) {
    case "ArrowRight":
      return (at + 1) % count;
    case "ArrowLeft":
      return (at - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** The mark's text: the count, "9+" past nine. */
export function badge(news: number): string {
  return news > 9 ? "9+" : String(news);
}
