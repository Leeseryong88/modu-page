import { RotateCcw, Trash2 } from "lucide-react";
import { labelFor, type SectionId } from "@/lib/page-model";
import type { SiteContent } from "@/lib/schema";

type RemovalProps = {
  content: SiteContent;
  disabled?: boolean;
  restore: (id: SectionId) => void;
};

export function RestoreSection({ content, id, disabled, restore }: RemovalProps & { id: SectionId }) {
  const title = labelFor(content, id);
  const pending = content.navigation?.pendingRemoval?.includes(id);
  return (
    <button
      type="button"
      className="restore-section"
      data-restore={id}
      aria-label={title + (pending ? " 삭제 취소 · 복구" : " 다시 표시 · 복구")}
      title={pending ? "최종 저장 전까지 복구할 수 있어요." : "이전에 표시하지 않은 영역이에요."}
      disabled={disabled}
      onClick={() => restore(id)}
    >
      <span>
        <del>{title}</del>
        <small>{pending ? "삭제 예정" : "기존 미표시"}</small>
      </span>
      <b>
        <RotateCcw size={14} />
        복구
      </b>
    </button>
  );
}

export function RemovalSummary({ content, disabled, restore }: RemovalProps) {
  const ids = content.navigation?.pendingRemoval;
  if (!ids?.length) return null;
  return (
    <div className="removal-summary">
      <h3>
        <Trash2 size={16} />
        삭제 예정 {ids.length}개
      </h3>
      <p>비공개 저장이나 공개를 마치면 해당 내용과 연결된 대표 버튼이 삭제돼요. 보관함 사진은 남아요.</p>
      {ids.map((id) => (
        <RestoreSection key={id} id={id} content={content} disabled={disabled} restore={restore} />
      ))}
    </div>
  );
}
