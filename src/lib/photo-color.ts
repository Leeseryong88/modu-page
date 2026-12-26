import type { SiteContent } from "./schema";
type Color = SiteContent["color"];

// Vote by hue and chroma. Ignore transparent borders, bright whites and
// deep shadows. Return an existing contrast-tested swatch, never raw pixels.
export function colorForPixels(rgba: Uint8ClampedArray): Color {
  const scores: Record<Color, number> = { green: 0, navy: 0, brown: 0, terracotta: 0, charcoal: 0 };
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const r = rgba[i],
      g = rgba[i + 1],
      b = rgba[i + 2];
    if (rgba[i + 3] < 180) continue;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      chroma = max - min;
    if (max < 26 || min > 244) continue;
    if (chroma < 19) {
      scores.charcoal += 0.32;
      continue;
    }
    const hue =
      ((max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4) * 60 + 360) %
      360;
    const key: Color =
      hue >= 65 && hue < 169
        ? "green"
        : hue >= 169 && hue < 282
          ? "navy"
          : hue >= 23 && hue < 65
            ? "brown"
            : "terracotta";
    scores[key] += Math.min(chroma / 72, 1.6);
  }
  return (Object.keys(scores) as Color[]).reduce(
    (best, key) => (scores[key] > scores[best] ? key : best),
    "charcoal",
  );
}
