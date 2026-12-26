import "@/components/visitor.css";
import "../management.css";
import { AuthGuard, AuthProvider } from "@/components/auth-provider";
import "@fontsource-variable/noto-sans-kr";
export const metadata = { robots: { index: false, follow: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <AuthProvider><AuthGuard>{children}</AuthGuard></AuthProvider>; }
