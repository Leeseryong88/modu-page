import { Suspense, type ReactNode } from "react";
import { OperationsFrame } from "./operations-frame";
import "@/components/plans.css";
import "./operations.css";

export const metadata = { title: "운영 관리" };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <p className="state-panel" role="status">
          운영 화면을 준비하고 있어요…
        </p>
      }
    >
      <OperationsFrame>{children}</OperationsFrame>
    </Suspense>
  );
}
