import { saveSite as save } from "@/lib/server/sites";
import { POLICY } from "@/lib/subscription";
// Existing publication scenarios explicitly choose the first free subscription.
export function saveSite(...args: Parameters<typeof save>) {
  if (args[3] !== undefined) args[8] = POLICY;
  return save(...args);
}
