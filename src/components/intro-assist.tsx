"use client";
import { useEffect, useRef, useState } from "react";
import { PenLine } from "lucide-react";
import type { SiteContent } from "@/lib/schema";
import { introOptions, type IntroField, localWriter, rewriteIntro } from "@/lib/intro-assist";
import { Dialog, DialogContent, DialogTitle, DialogTrigger, DialogDescription } from "./ui/dialog";
import { Button } from "./ui/button";

type Props = { content: SiteContent; field: IntroField; apply: (text: string) => void };
export function IntroAssist({ content, field, apply }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="intro-launch">
          <PenLine size={15} />
          문구 추천
        </button>
      </DialogTrigger>
      {open && (
        <Writer
          content={content}
          field={field}
          apply={(text) => {
            apply(text);
            setOpen(false);
          }}
        />
      )}
    </Dialog>
  );
}
function Writer({ content, field, apply }: Props) {
  const name = field === "tagline" ? "한 줄 소개" : "소개글";
  const [note, setNote] = useState("");
  const [ai, setAI] = useState("");
  const [message, say] = useState("");
  const [busy, setBusy] = useState(false);
  const [available, enable] = useState(false);
  const request = useRef<AbortController | null>(null);
  const suggestions = introOptions(content, field, note);
  useEffect(() => {
    let live = true;
    void localWriter().then((model) => {
      if (live) enable(!!model);
    });
    return () => {
      live = false;
      request.current?.abort();
    };
  }, []);
  async function generate() {
    if (busy || !note.trim()) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 18000);
    say("");
    setBusy(true);
    setAI("");
    try {
      const model = await localWriter();
      if (!model) throw Error();
      const text = await rewriteIntro(model, field, note, controller.signal);
      if (!text || controller.signal.aborted) throw Error();
      setAI(text);
    } catch {
      say("기기에서 문구를 만들 수 없어요. 아래 추천 문구를 이용해 주세요.");
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }
  return (
    <DialogContent
      className="intro-writer"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        document.querySelector<HTMLElement>(".intro-writer h2")?.focus({ preventScroll: true });
      }}
    >
      <DialogTitle tabIndex={-1}>{name} 문구 추천</DialogTitle>
      <DialogDescription>
        전하고 싶은 내용을 적고 어울리는 문장을 골라 보세요. 선택하면 초안에 적용돼요.
      </DialogDescription>
      <label>
        담고 싶은 말
        <textarea
          maxLength={field === "tagline" ? 70 : 350}
          value={note}
          rows={3}
          disabled={busy}
          placeholder="예) 반려견과 함께 쉬어 가는 동네 카페"
          onChange={(e) => {
            setNote(e.target.value);
            setAI("");
            say("");
          }}
        />
      </label>
      {!!content[field] && (
        <button
          type="button"
          className="intro-existing"
          disabled={busy}
          onClick={() => {
            setNote(content[field].slice(0, field === "tagline" ? 70 : 350));
            setAI("");
            say("");
          }}
        >
          지금 쓴 글 가져오기
        </button>
      )}
      {available && (
        <div className="intro-ai">
          <Button
            variant="outline"
            type="button"
            disabled={!note.trim() || busy}
            onClick={() => void generate()}
          >
            {busy ? "문장 만드는 중…" : "기기에서 AI로 다듬기"}
          </Button>
          <p>이 기기의 AI에 위 글만 전달해요.</p>
        </div>
      )}
      <div role="status">
        {message ||
          (!suggestions.length && !ai ? "조금 더 짧게 적어 보세요." : "사실과 맞는지 확인하고 골라 주세요.")}
      </div>
      <div className="intro-options">
        {[...(ai ? [ai] : []), ...suggestions.filter((t) => t !== ai)].map((text) => (
          <button type="button" key={text} onClick={() => apply(text)}>
            <span>{text}</span>
            <b>{text === ai ? "AI 문구 쓰기" : "이 문구 쓰기"}</b>
          </button>
        ))}
      </div>
    </DialogContent>
  );
}
