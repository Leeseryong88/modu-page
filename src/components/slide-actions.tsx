"use client";
import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Archive,
  Clock3,
  Copy,
  Ellipsis,
  Images,
  Paintbrush,
  ListTree,
  Share2,
  Trash2,
  Columns2,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";
import { editorSections, labelFor, sectionOrder, sectionPeers, type SectionId } from "@/lib/page-model";
import { slideTools } from "@/lib/editor-slides";
import type { SiteContent } from "@/lib/schema";
import type { SidebarTab } from "./editor-sidebar";

export function StudioSettings({
  close,
  openTool,
  versions,
  compare,
  menu,
  photos,
  polish,
  hasLive,
}: {
  close: () => void;
  openTool: (tab: SidebarTab) => void;
  versions: () => void;
  compare: () => void;
  menu: () => void;
  photos: () => void;
  polish: () => void;
  hasLive: boolean;
}) {
  function open(action: () => void) {
    close();
    action();
  }
  return (
    <Dialog
      open
      onOpenChange={(show) => {
        if (!show) close();
      }}
    >
      <DialogContent className="slide-settings">
        <DialogTitle>홈페이지 설정</DialogTitle>
        <DialogDescription>홈페이지 전체에 적용할 설정을 선택하세요.</DialogDescription>
        <div>
          <button onClick={() => open(menu)}>
            <ListTree />
            이름과 메뉴
          </button>
          <button onClick={() => open(polish)}>
            <Paintbrush />
            디자인 다듬기
          </button>
          <button onClick={() => open(() => openTool("sharing"))}>
            <Share2 />
            공유 설정
          </button>
          <button onClick={() => open(photos)}>
            <Images />
            사진 자동 배치
          </button>
          <button onClick={() => open(() => openTool("files"))}>
            <Archive />
            초안 파일
          </button>
          <button onClick={() => open(versions)}>
            <Clock3 />
            이전 버전
          </button>
          {hasLive && (
            <button onClick={() => open(compare)}>
              <Columns2 />
              공개본과 비교
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SlideActions({
  content,
  part,
  move,
  duplicate,
  remove,
  disabled,
}: {
  content: SiteContent;
  part: SectionId;
  move: (to: number) => void;
  duplicate: () => void;
  remove: () => void;
  disabled: boolean;
}) {
  const [open, show] = useState(false);
  const rows = editorSections(content).filter((id) => !content.navigation?.hidden.includes(id));
  const siblings = sectionPeers(content, part, rows);
  const index = siblings.indexOf(part);
  const order = sectionOrder(content);
  function run(action: () => void) {
    show(false);
    action();
  }
  return (
    <Dialog open={open} onOpenChange={show}>
      <DialogTrigger type="button" className="slide-options" disabled={disabled} aria-label="슬라이드 관리">
        <Ellipsis />
        관리
      </DialogTrigger>
      <DialogContent className="slide-settings single-slide">
        <DialogTitle>{labelFor(content, part)} 관리</DialogTitle>
        <DialogDescription>선택한 슬라이드의 위치나 구성을 바꿔 보세요.</DialogDescription>
        <div>
          {index > 0 && (
            <button onClick={() => run(() => move(order.indexOf(siblings[index - 1])))}>
              <ArrowUp />
              위로 이동
            </button>
          )}
          {index >= 0 && index < siblings.length - 1 && (
            <button onClick={() => run(() => move(order.indexOf(siblings[index + 1])))}>
              <ArrowDown />
              아래로 이동
            </button>
          )}
          {slideTools(content, part).duplicate && (
            <button onClick={() => run(duplicate)}>
              <Copy />
              슬라이드 복제
            </button>
          )}
          <button className="slide-danger" onClick={() => run(remove)}>
            <Trash2 />
            해당 영역 삭제하기
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
