import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import { Card } from "../og/card";

export const dynamic = "force-static";

const uri = async (path: string) => `data:image/png;base64,${(await readFile(path)).toString("base64")}`;

/** Social card for link previews, built once by the static export as out/og.png, so hosts serve it as image/png. */
export async function GET() {
  const [regular, semibold, logo, shot] = await Promise.all([
    // Inter's latin woff files sit beside the card, so the build needs no network
    readFile("app/og/inter-400.woff"),
    readFile("app/og/inter-600.woff"),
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
