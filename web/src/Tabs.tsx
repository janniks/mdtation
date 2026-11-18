import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { badge, roam } from "./tabs.ts";
import type { Doc } from "./wire.ts";
import "./tabs.css";

interface Props {
  docs: Doc[];
  front: string;
  pick: (id: string) => void;
  add: () => void;
}

/** The files of the session as pills on one track; shown from the second file on. */
export function Tabs(props: Props) {
  return props.docs.length < 2 ? null : <Strip {...props} />;
}

function Strip({ docs, front, pick, add }: Props) {
  const track = useRef<HTMLDivElement>(null);

  // The tab in front scrolls into the track, also when the track narrows; the page itself never scrolls for it.
  function reveal() {
    const box = track.current;
    const tab = box?.querySelector<HTMLElement>("[aria-selected=true]");
    if (!box || !tab) {
      return;
    }
    const left = tab.offsetLeft;
    if (left < box.scrollLeft || left + tab.offsetWidth > box.scrollLeft + box.clientWidth) {
      box.scrollLeft = left - (box.clientWidth - tab.offsetWidth) / 2;
    }
  }

  useLayoutEffect(reveal, [front, docs.length]);

  useEffect(() => {
    const box = track.current;
    if (!box) {
      return;
    }
    const watch = new ResizeObserver(reveal);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  function key(e: KeyboardEvent) {
    const tabs = Array.from(track.current?.querySelectorAll<HTMLElement>("[role=tab]") ?? []);
    const to = roam(
      e.key,
      tabs.findIndex((t) => t === document.activeElement),
      tabs.length,
    );
    if (to === null) {
      return;
    }
    e.preventDefault();
    tabs[to]?.focus();
  }

  return (
    <div class="mt-files">
      <div ref={track} class="mt-track" role="tablist" aria-label="Files" onKeyDown={key}>
        {docs.map((d) => (
          <button
            key={d.id}
            type="button"
            role="tab"
            class="mt-tab"
            aria-selected={d.id === front}
            tabIndex={d.id === front ? 0 : -1}
            title={d.name}
            aria-label={d.news > 0 ? `${d.name}, ${d.news} new` : undefined}
            onClick={() => pick(d.id)}
          >
            <span class="mt-name">{d.name}</span>
            {d.news > 0 && (
              <span class="mt-news" aria-hidden="true">
                {badge(d.news)}
              </span>
            )}
          </button>
        ))}
      </div>
      <button type="button" class="mt-chip mt-add" onClick={add} aria-keyshortcuts="n">
        New
      </button>
    </div>
  );
}
