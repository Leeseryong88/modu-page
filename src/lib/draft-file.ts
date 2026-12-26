import { z } from "zod";
import { contentSchema, type SiteContent } from "./schema";
import { navigationFor } from "./page-model";

export const MAX_DRAFT_FILE_BYTES = 2 * 1024 * 1024;
// A file can contain an unfinished phone number. Keep links subject to the
// same URL validation as a saved draft. Never import identity or revision.
const draftFile = z
  .object({
    content: contentSchema.safeExtend({ phone: z.string().max(24) }),
    slug: z.string().max(30),
  })
  .strict();

export function parseDraftFile(source: string, current: SiteContent): SiteContent | null {
  try {
    const result = draftFile.safeParse(JSON.parse(source));
    if (!result.success) return null;
    const { content } = result.data;
    const mode = navigationFor(current).mode;
    if (mode === navigationFor(content).mode) return content;
    // Importing a file never changes a site's legacy reading mode.
    return { ...content, navigation: { ...navigationFor(content), mode } };
  } catch {
    return null;
  }
}
