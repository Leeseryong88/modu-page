import { Dashboard } from "@/components/dashboard";

export const metadata = { title: "내 사이트" };
export default async function Page({ searchParams }: PageProps<"/dashboard">) {
  const { view } = await searchParams;
  const current = view === "settings" || view === "stats" || view === "sharing" ? view : "home";
  return <Dashboard key={current} view={current} />;
}
