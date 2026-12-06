import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import { Card } from "../og/card";

export const dynamic = "force-static";

/** TTF for one Google font, fetched at build; an old user agent makes the CSS API hand out ttf, which satori can read. */
async function font(family: string, weight: number) {
  const css = await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 6.1; rv:30.0) Gecko/20100101 Firefox/30.0" },
  }).then((r) => r.text());
  const url = css.match(/src: url\(([^)]+)\)/)?.[1];
  if (!url) throw new Error(`no ttf url for ${family}`);
  return fetch(url).then((r) => r.arrayBuffer());
}

const uri = async (path: string) => `data:image/png;base64,${(await readFile(path)).toString("base64")}`;

/** Social card for link previews, built once by the static export as out/og.png, so hosts serve it as image/png. */
export async function GET() {
  const [regular, semibold, logo, shot] = await Promise.all([
    font("Inter", 400),
    font("Inter", 600),
    uri("app/icon.png"),
    uri("public/media/og/terminal.png"),
  ]);
  return new ImageResponse(<Card sans="Inter" logo={logo} shot={shot} />, {
    width: 1200,
    height: 630,
    fonts: [
      { name: "Inter", data: regular, weight: 400 },
      { name: "Inter", data: semibold, weight: 600 },
    ],
  });
}
