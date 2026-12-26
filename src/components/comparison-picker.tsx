import { useState } from "react";
import { Columns2 } from "lucide-react";
import type { SiteContent } from "@/lib/schema";
import { projectBefore } from "@/lib/experience";
import { mediaUrl } from "@/lib/media";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "./ui/dialog";

// Mount one visual picker only when the owner asks for it. A 60-image
// gallery shouldn't construct a select full of 59 choices 60 times.
export function ComparisonPicker({
  rows,
  index,
  ownerId,
  apply,
}: {
  rows: SiteContent["projects"];
  index: number;
  ownerId: string;
  apply: (id?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const item = rows[index];
  const current = projectBefore(rows, item);
  function pick(id?: string) {
    apply(id);
    setOpen(false);
  }
  return (
    <div className="cp-field cp-before">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <button type="button" data-field={`projects.${index}.beforeId`}>
            {current?.image ? (
              <img
                loading="lazy"
                width="42"
                height="42"
                alt=""
                src={mediaUrl(ownerId, current.image, undefined, "thumb")}
              />
            ) : (
              <Columns2 size={17} />
            )}
            {current ? "변경 전 · " + current.title : "전후 비교 사진 선택"}
          </button>
        </DialogTrigger>
        {open && (
          <DialogContent className="comparison-picker">
            <DialogTitle>변경 전 사진 고르기</DialogTitle>
            <DialogDescription>
              방문자가 ‘{item.title || "선택한 사진"}’을 열면 두 장을 겹쳐서 비교할 수 있어요.
            </DialogDescription>
            <button type="button" className="comparison-off" onClick={() => pick()}>
              비교 없이 한 장만 보기
            </button>
            <div>
              {rows.map((other) =>
                other.id !== item.id && other.image && other.title.trim() ? (
                  <button
                    type="button"
                    key={other.id}
                    aria-pressed={current?.id === other.id}
                    onClick={() => pick(other.id)}
                  >
                    <img loading="lazy" src={mediaUrl(ownerId, other.image, undefined, "thumb")} alt="" />
                    {other.title}
                  </button>
                ) : null,
              )}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
