// Decorative illustrations are bundled with the site. They are never owner photos or portfolio work.
export const coverArtKeys = [
  "coffee", "bread", "table", "harbor", "pet", "botanic", "care", "forest", "camp",
  "build", "workshop", "office", "books", "movement", "studio", "garden", "network", "gather",
  "hair", "nail", "herbs", "pool", "grill", "accounts", "clean",
  "drafting", "pilates", "garage", "print", "produce", "wedding", "pasta", "catch", "window", "stage",
] as const;
export type CoverArt = (typeof coverArtKeys)[number];
export function artSource(key: CoverArt) {
  return "/images/cover-art/" + key + ".svg";
}
