"use client";

import { useState } from "react";
import { ChevronRight, Layers, Type } from "lucide-react";
import { stepTitle } from "@/lib/editor-guide";
import { mediaUrl } from "@/lib/media";
import type { SiteContent, CanvasObject } from "@/lib/schema";
import type { SitePart } from "@/lib/page-model";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

// A full-size picture may obscure another item. All visible placements
// remain selectable here, grouped by their actual position on the site.
export function ObjectPicker({
  owner,
  content,
  parts,
  disabled,
  select,
}: {
  owner: string;
  content: SiteContent;
  parts: SitePart[];
  disabled: boolean;
  select: (item: CanvasObject) => void;
}) {
  const [open, setOpen] = useState(false);
  const groups = parts
    .map((part) => ({
      part,
      items: content.objects?.filter((item) => item.part === part).reverse() ?? [],
    }))
    .filter((group) => group.items.length);
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  if (!total) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        className="pick-objects"
        disabled={disabled}
        aria-label={"배치한 요소 " + total + "개 보기"}
      >
        <Layers />
        요소 <b>{total}</b>
      </DialogTrigger>
      <DialogContent className="placed-objects">
        <DialogTitle>배치한 사진과 글상자</DialogTitle>
        <DialogDescription>
          겹쳐서 보이지 않는 사진과 글상자도 여기서 선택할 수 있어요. 각 영역의 맨 앞에 있는 것부터
          보여드려요.
        </DialogDescription>
        {groups.map(({ part, items }) => (
          <section key={part}>
            <h3>{stepTitle(content, part)}</h3>
            {items.map((item, index) => (
              <button
                key={item.id}
                type="button"
                data-pick-object={item.id}
                onClick={() => {
                  setOpen(false);
                  select(item);
                }}
                disabled={disabled}
              >
                {item.type === "image" ? (
                  <img src={mediaUrl(owner, item.image, undefined, "thumb")} alt="" />
                ) : (
                  <span aria-hidden>
                    <Type />
                  </span>
                )}
                <span>
                  <small>
                    {item.type === "image" ? "사진" : "글상자"} · {index + 1}/{items.length}
                  </small>
                  <strong>
                    {item.type === "image" ? item.alt || "설명 없는 사진" : item.text || "빈 글상자"}
                  </strong>
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
