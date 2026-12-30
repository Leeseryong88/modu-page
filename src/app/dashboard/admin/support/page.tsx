"use client";
import { SupportCenter } from "@/components/support-center";
import { useOperations } from "../operations-frame";

export default function SupportAdminPage() {
  const { refresh } = useOperations();
  return <SupportCenter onRefresh={refresh} />;
}
