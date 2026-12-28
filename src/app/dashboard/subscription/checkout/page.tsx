import { redirect } from "next/navigation";
import TestCheckout from "./test-checkout";

export default function CheckoutPage() {
  if (process.env.MODU_TOSS_MODE !== "test") redirect("/dashboard/subscription");
  return <TestCheckout />;
}
