// Renders the install icons from src/app/icon.svg. Run from web/:
//   node scripts/pwa-icons.mjs
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const PAPER = "#fffdf7";
const svg = await readFile("src/app/icon.svg");
const art = (size) =>
  sharp(svg, { density: (72 * size) / 48 })
    .resize(size, size)
    .png()
    .toBuffer();

for (const size of [192, 512]) {
  await sharp(await art(size)).toFile(`public/icon-${size}.png`);
}

// Maskable: launchers may crop to a circle, so the art stays inside the middle.
await sharp({
  create: { width: 512, height: 512, channels: 4, background: PAPER },
})
  .composite([{ input: await art(360), gravity: "centre" }])
  .png()
  .toFile("public/icon-maskable-512.png");
