import TestPage from "./test-panel";
import LivePanel from "./live-panel";

export default function BillingPage() {
  return process.env.MODU_TOSS_MODE === "live" ? <LivePanel /> : <TestPage />;
}
