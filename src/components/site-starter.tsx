"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { designs } from "@/lib/site-structure";
import { EXAMPLES, type BusinessExample } from "@/lib/examples";
import { identitySchema, personalize } from "@/lib/personalize";
import { SIGNATURES } from "@/lib/examples";
import { api } from "@/lib/api-client";
import type { SiteRecord } from "@/lib/schema";
import { BrandLogo } from "./site-header";
import { ProfileCover } from "./profile-cover";
import { ExamplePreviewDialog } from "./example-preview-dialog";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./site-starter.css";

export function SiteStarter({ site, exampleSlug, onStarted, onContinue }: {
  site: SiteRecord; exampleSlug?: string; onStarted: (site: SiteRecord, exampleName?: string) => void; onContinue: () => void;
}) {
  const [setup] = useState(() => {
    if (typeof window === "undefined" || !SIGNATURES.some(item => item.slug === exampleSlug)) return null;
    const id = new URLSearchParams(window.location.search).get("setup");
    if (!id) return null;
    try {
      const parsed = identitySchema.safeParse(JSON.parse(sessionStorage.getItem("modu-" + id) || "null"));
      return parsed.success ? { id, identity: parsed.data } : null;
    } catch { return null; }
  });
  const [selected, setSelected] = useState<BusinessExample | null>(() => EXAMPLES.find(item => item.slug === exampleSlug) ?? null);
  const identity = setup && selected?.slug === exampleSlug ? setup.identity : undefined;
  const previewSite = selected && identity ? {...selected, content: personalize(selected.content,identity)} : selected;
  const [blankConfirm, setBlankConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(exampleSlug && !EXAMPLES.some(item => item.slug === exampleSlug) ? "이 예시는 더 이상 제공하지 않아요. 아래에서 다른 예시를 선택해주세요." : "");
  const pending = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const replacing = site.revision > 0;
  function preview(example: BusinessExample) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError(""); setSelected(example);
  }
  async function start(example: BusinessExample | null) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try {
      const next = await api<SiteRecord>("/api/site/start", { method: "POST", body: JSON.stringify({ exampleSlug: example?.slug ?? null, revision: site.revision, replaceDraft: replacing, identity: example ? identity : undefined }) });
      if (setup) { try { sessionStorage.removeItem("modu-" + setup.id); } catch {} }
      window.history.replaceState(null, "", "/dashboard/editor");
      onStarted(next, identity ? undefined : example?.content.name);
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (e) { setError((e as Error).message); }
    finally { pending.current = false; setBusy(false); }
  }
  const replacementNotice = replacing ? `현재 초안 ‘${site.draft.name || "작성 중인 홈페이지"}’의 내용을 바꿉니다. 공개 중인 홈페이지와 주소는 유지돼요.` : identity ? "이름과 소개, 표지 사진만 비공개로 저장합니다. 경력과 작업은 직접 추가하세요." : "예시의 글과 사진, 디자인을 비공개로 복사해요. 공개 전 이름·경력·수치·후기·일정을 내 정보로 바꿔주세요.";
  return <div className="site-starter">
    <header className="starter-header"><BrandLogo /><Link href="/dashboard">관리 화면</Link></header>
    <main id="main" className="starter-main">
      <div className="starter-intro"><h1>어떤 사이트로 시작할까요?</h1><p>디자인을 누르면 실제 사이트가 열려요. 내 글과 사진을 넣은 뒤에도 디자인을 바꿀 수 있어요.</p></div>
      {replacing && <div className="starter-existing"><div><strong>이미 작성한 홈페이지가 있어요.</strong><p>기존 내용을 이어서 편집하거나, 확인 후 새 구성으로 바꿀 수 있어요.</p></div><Button variant="outline" onClick={onContinue} disabled={busy}>기존 초안 이어서 편집</Button></div>}
      {error && !selected && !blankConfirm && <p className="feedback error" role="alert">{error}</p>}
      <section className="start-looks" aria-label="디자인 선택">
        {SIGNATURES.map((example,i)=><button key={example.slug} onClick={()=>preview(example)} disabled={busy}>
          <ProfileCover content={example.content} src={example.hero}/>
          <strong>{designs[i].name}<small>전체 보기 ↗</small></strong>
          <span>{designs[i].hint}</span>
        </button>)}
      </section>
      <button className="start-empty" disabled={busy} onClick={()=>replacing?setBlankConfirm(true):void start(null)}>빈 페이지로 시작하기</button>
    </main>
    <ExamplePreviewDialog example={previewSite} onClose={() => setSelected(null)} opener={opener} busy={busy} footer={<div className="starter-preview-action"><div><strong>{replacing ? "현재 초안을 이 예시로 바꿀까요?" : "이 모습에서, 나의 이야기로."}</strong><p>{replacementNotice}</p>{error && <p className="field-error" role="alert">{error}</p>}</div><Button onClick={() => selected && void start(selected)} disabled={busy}>{busy ? "사진과 내용을 가져오고 있어요…" : replacing ? "초안을 이 예시로 바꾸기" : identity ? "내 초안 만들기" : "이 예시로 시작하기"}</Button><span className="sr-only" role="status">{busy ? "예시 사진과 내용을 내 초안으로 복사하고 있어요." : ""}</span></div>} />
    <Dialog open={blankConfirm} onOpenChange={open => { if (!busy) setBlankConfirm(open); }}><DialogContent><DialogTitle>빈 페이지로 다시 시작할까요?</DialogTitle><DialogDescription>{replacementNotice}</DialogDescription><div className="dialog-actions"><Button variant="outline" onClick={() => setBlankConfirm(false)} disabled={busy}>취소</Button><Button onClick={() => void start(null)} disabled={busy}>{busy ? "준비 중…" : "초안을 빈 페이지로 바꾸기"}</Button></div>{error && <p className="field-error" role="alert">{error}</p>}</DialogContent></Dialog>
  </div>;
}
