import { labelFor, type SectionId } from "@/lib/page-model";
import { assignPage } from "@/lib/section-edit";
import type { SiteContent } from "@/lib/schema";
import type { ChangeSite } from "./site-builder";

export function SectionPageField({
  content,
  id,
  page,
  roots,
  change,
}: {
  content: SiteContent;
  id: SectionId;
  page: SectionId;
  roots: SectionId[];
  change: ChangeSite;
}) {
  return (
    <label className="cp-field">
      <span>표시할 페이지</span>
      <select
        value={page}
        onChange={(e) => {
          const target = e.target.value as SectionId;
          change((old) => assignPage(old, id, target));
        }}
      >
        <option value={id}>별도 페이지로 표시</option>
        {roots
          .filter((k) => k !== id)
          .map((k) => (
            <option key={k} value={k}>
              {labelFor(content, k)} 페이지에 함께 표시
            </option>
          ))}
      </select>
    </label>
  );
}
