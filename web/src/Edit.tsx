import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import type { Editor } from "./editor.ts";
import { Fault, type Op } from "./wire.ts";
import "./edit.css";

interface Props {
  text: string;
  act: (op: Op) => void;
  fail: (err: Fault) => void;
}

/** The page as an editor; the library loads as its own chunk on first use. */
export function Edit(props: Props) {
  const host = useRef<HTMLElement>(null);
  const editor = useRef<Editor | null>(null);
  // The editor is made once, so its callback reads the newest props through this.
  const latest = useRef(props);
  latest.current = props;
  // The text the editor last sent: coming back as a prop, it is the editor's own and is not set again.
  const sent = useRef<string | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) {
      return;
    }
    const gone = { now: false };
    import("./editor.ts")
      .then(({ mount }) =>
        mount(el, latest.current.text, (text) => {
          sent.current = text;
          latest.current.act({ op: "edit", text });
        }),
      )
      .catch(
        (err: unknown) =>
          new Fault(503, `The editor did not open. ${err instanceof Error ? err.message : ""}`),
      )
      .then((out) => {
        if (out instanceof Fault) {
          latest.current.fail(out);
          return;
        }
        if (gone.now) {
          out.close();
          return;
        }
        editor.current = out;
        out.set(latest.current.text);
      });
    return () => {
      gone.now = true;
      editor.current?.close();
      editor.current = null;
    };
  }, []);

  // Layout, not a plain effect: an outside rewrite lands before the next key, never after it.
  useLayoutEffect(() => {
    if (props.text !== sent.current) {
      editor.current?.set(props.text);
    }
  }, [props.text]);

  return <main ref={host} class="mt-doc mt-edit" />;
}
