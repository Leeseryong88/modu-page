import { ManagementFrame } from "@/components/management-frame";
import { SupportCenter } from "@/components/support-center";

export const metadata = { title: "고객센터" };

export default function SupportPage() {
  return (
    <ManagementFrame current="support" className="help-main">
      <SupportCenter />
    </ManagementFrame>
  );
}
