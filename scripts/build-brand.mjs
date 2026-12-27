// Build browser and home-screen icons from the same SVG as the site header.
import sharp from "sharp";
import { readFile, writeFile } from "node:fs/promises";

const mark = await readFile("public/brand/mark.svg");
const render = (size) => sharp(mark, { density: 384 }).resize(size, size).png();
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((size) => render(size).toBuffer()));
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach((img, i) => {
  const base = 6 + i * 16;
  header[base] = header[base + 1] = sizes[i];
  header.writeUInt16LE(1, base + 4);
  header.writeUInt16LE(32, base + 6);
  header.writeUInt32LE(img.length, base + 8);
  header.writeUInt32LE(offset, base + 12);
  offset += img.length;
});
await writeFile("public/favicon.ico", Buffer.concat([header, ...images]));
await render(180).flatten({ background: "#ffffff" }).toFile("public/brand/ismypage-apple.png");
