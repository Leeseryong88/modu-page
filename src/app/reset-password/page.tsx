import { redirect } from "next/navigation";
import { authReturnPath } from "@/lib/start-path";

// Preserve saved links without exposing a retired authentication method.
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  redirect("/login?next=" + encodeURIComponent(authReturnPath((await searchParams).next)));
}
