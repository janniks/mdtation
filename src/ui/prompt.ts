/** Single-line prompt; callers own parsing and actions. Centred in a box, or with `foot` one row
 * over the status row (`/`, the input, a note at the right), so it covers no body row. */
import { BoxRenderable, InputRenderable, TextRenderable } from "@opentui/core";
import type { CliRenderer, KeyEvent } from "@opentui/core";
import { center } from "./overlay.ts";
import type { Overlay } from "./overlay.ts";
import { THEME } from "../core/theme.ts";

/** Columns kept for the note at the right of a `foot` prompt. */
const NOTE = 14;

export class Prompt implements Overlay {
  readonly node: BoxRenderable;
  private readonly input: InputRenderable;
  private readonly tail?: TextRenderable;

  constructor(
    private readonly renderer: CliRenderer,
    private readonly opts: {
      title: string;
      submit: (text: string) => void;
      close: () => void;
      /** One row on the status row instead of a centred box. */
      foot?: boolean;
      /** Called with the text after each keystroke. */
      input?: (text: string) => void;
      /** Placeholder while the input is empty. */
      hint?: string;
    },
  ) {
    const foot = opts.foot === true;
    const width = foot ? renderer.width : Math.max(30, Math.min(60, renderer.width - 4));
    this.node = new BoxRenderable(renderer, {
      id: "mdtation-prompt",
      position: "absolute",
      width,
      height: foot ? 1 : 3,
      zIndex: 10,
      ...(foot
        ? { flexDirection: "row", backgroundColor: THEME.bar }
        : {
            border: true,
            title: ` ${opts.title} `,
            titleAlignment: "center",
            borderColor: THEME.accent,
            backgroundColor: THEME.panel,
            paddingLeft: 1,
            paddingRight: 1,
          }),
    });
    this.input = new InputRenderable(renderer, {
      textColor: THEME.text,
      focusedTextColor: THEME.text,
      placeholderColor: THEME.muted,
      placeholder: opts.hint,
      width: foot ? Math.max(1, width - 2 - NOTE) : width - 4,
      backgroundColor: foot ? THEME.bar : THEME.input,
      focusedBackgroundColor: foot ? THEME.bar : THEME.input,
    });
    this.input.on("input", () => opts.input?.(this.input.value));
    if (foot) {
      this.node.add(new TextRenderable(renderer, { content: "/ ", fg: THEME.accent, width: 2 }));
      this.node.add(this.input);
      this.tail = new TextRenderable(renderer, { content: "", fg: THEME.hint, width: NOTE });
      this.node.add(this.tail);
    } else {
      this.node.add(this.input);
    }
    this.place();
    this.input.focus();
  }

  /** Text at the right of a `foot` prompt, such as the hit count. */
  note(text: string): void {
    if (this.tail) {
      this.tail.content = `${text} `.padStart(NOTE);
    }
  }

  cancel(): void {
    this.opts.close();
  }

  key(e: KeyEvent): boolean {
    if (e.name === "escape") {
      e.preventDefault();
      this.opts.close();
    } else if (e.name === "return" || e.name === "enter") {
      e.preventDefault();
      const text = this.input.value;
      this.opts.close();
      this.opts.submit(text);
    }
    return true;
  }

  place(): void {
    if (this.opts.foot) {
      this.node.left = 0;
      this.node.top = Math.max(0, this.renderer.height - 1);
      this.node.width = this.renderer.width;
      this.input.width = Math.max(1, this.renderer.width - 2 - NOTE);
      return;
    }
    center(this.node, this.renderer, 3);
  }

  away(): boolean {
    return !this.input.value.trim();
  }

  dispose(): void {
    this.input.blur();
    this.node.destroyRecursively();
  }
}
