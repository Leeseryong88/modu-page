import { RotateCcw, Settings, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { labelFor, type SectionId } from "@/lib/page-model";
import type { SiteContent } from "@/lib/schema";

type RemovalProps = {
  content: SiteContent;
  disabled?: boolean;
  restore: (id: SectionId) => void;
};

type RemovedRow = Pick<RemovalProps, "content" | "disabled"> & { id: SectionId; badge?: React.ReactNode } & (
    | { manage: (id: SectionId) => void; restore?: never }
    | { restore: (id: SectionId) => void; manage?: never }
  );

export function RestoreSection({ content, id, badge, disabled, restore, manage }: RemovedRow) {
  const title = labelFor(content, id);
  const pending = content.navigation?.pendingRemoval?.includes(id);
  return (
    <div className="restore-section" data-removed={id}>
      <span>
        {badge}
        <del>{title}</del>
        <small>{pending ? "삭제 예정" : "기존 미표시"}</small>
      </span>
      {manage ? (
        <button
          type="button"
          className="removed-settings"
          data-manage-removed={id}
          aria-label={title + " 복구 및 삭제 설정"}
          title="복구 및 삭제 설정"
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={() => manage(id)}
        >
          <Settings size={17} />
        </button>
      ) : (
        <button
          type="button"
          data-restore={id}
          aria-label={title + " 복구"}
          disabled={disabled}
          onClick={() => restore(id)}
        >
          <RotateCcw size={14} /> 복구
        </button>
      )}
    </div>
  );
}

export function RemovedSlideDialog({
  title,
  locked,
  saving,
  offline,
  conflict,
  error,
  close,
  restore,
  remove,
}: {
  title: string;
  locked: boolean;
  saving: boolean;
  offline: boolean;
  conflict: boolean;
  error?: string;
  close: () => void;
  restore: () => void;
  remove: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !locked) close();
      }}
    >
      <DialogContent className="removed-dialog">
        <DialogTitle>‘{title}’ 슬라이드</DialogTitle>
        <DialogDescription>
          복구하면 원래 자리로 돌아와요. 완전 삭제하면 이 슬라이드와 연결된 버튼이 초안에서 사라져요. 이
          작업은 되돌릴 수 없어요.
        </DialogDescription>
        <p>보관함 사진과 현재 공개된 홈페이지는 그대로 유지돼요.</p>
        {offline ? (
          <p role="status">인터넷에 연결하면 완전 삭제할 수 있어요.</p>
        ) : error ? (
          <p role="alert">{error}</p>
        ) : saving ? (
          <p role="status">{locked ? "삭제하는 중이에요." : "초안을 저장하고 있어요."}</p>
        ) : null}
        <div className="dialog-actions">
          <Button variant="outline" disabled={locked} onClick={restore}>
            <RotateCcw size={16} /> 복구
          </Button>
          <Button variant="destructive" disabled={locked || saving || offline || conflict} onClick={remove}>
            <Trash2 size={16} /> 완전 삭제
          </Button>
        </div>
      </DialogContent>
    </Dialog>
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
