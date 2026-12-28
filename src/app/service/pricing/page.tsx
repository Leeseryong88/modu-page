import { Pricing } from "@/components/plan-pages";
import { liveConfig } from "@/lib/server/toss-live-api";
export const metadata = { title: "요금제" };
export default function Page() {
  // Fail the production build before advertising a misconfigured checkout.
  if (process.env.MODU_TOSS_MODE === "live") liveConfig();
  return <Pricing />;
}
