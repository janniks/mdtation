/** One-row notice floating over a corner of the body; hidden while it has no text.
 * It comes and goes by fading between the page color and its own. */
import { BoxRenderable, TextRenderable } from "@opentui/core";
import type { CliRenderer } from "@opentui/core";
import { displayWidth } from "../core/unicode.ts";
import { THEME, ease, mix } from "../core/theme.ts";

/** A notice eases in and out over these ms, redrawn every `FRAME`. */
const EASE = 240;
const FRAME = 40;

export class Toast {
  readonly node: BoxRenderable;
  private readonly text: TextRenderable;
  private shown = false;
  private at = 0;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly renderer: CliRenderer,
    click: () => void,
  ) {
    this.node = new BoxRenderable(renderer, {
      position: "absolute",
      zIndex: 50,
      height: 1,
      visible: false,
      backgroundColor: THEME.input,
      onMouseUp: click,
    });
    this.text = new TextRenderable(renderer, { content: "", fg: THEME.badge, selectable: false });
    this.node.add(this.text);
  }

  /** Show `text` on screen row `top`, against the right edge; empty text fades it out. */
  set(text: string, top: number): void {
    if (text) {
      this.text.content = ` ${text} `;
      this.node.width = displayWidth(text) + 2;
      this.node.top = top;
      this.node.left = Math.max(0, this.renderer.width - displayWidth(text) - 3);
    }
    if ((text !== "") !== this.shown) {
      this.shown = text !== "";
      this.at = Date.now();
      this.tick();
    }
  }

  private tick(): void {
    clearTimeout(this.timer);
    const x = (Date.now() - this.at) / EASE;
    // 0 is the notice's own colors, 1 is the page: gone.
    const t = this.shown ? 1 - ease(x) : ease(x);
    this.node.visible = this.shown || x < 1;
    this.node.backgroundColor = mix(THEME.input, THEME.page, t);
    this.text.fg = mix(THEME.badge, THEME.page, t);
    this.renderer.requestRender();
    if (x < 1) this.timer = setTimeout(() => this.tick(), FRAME);
  }
}
