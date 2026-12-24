"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { designs } from "@/lib/site-structure";
import { SIGNATURES } from "@/lib/examples";
import { exampleEditorHref } from "@/lib/start-path";
import { identitySchema, personalize } from "@/lib/personalize";
import { ProfileCover } from "./profile-cover";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";

export function QuickStart({ initial, close }: { initial: number; close: () => void }) {
  const router = useRouter();
  const [index, setIndex] = useState(initial);
  const [identity,setIdentity] = useState({ name: "", specialty: "", tagline: "" });
  const [error,setError] = useState("");
  const template = SIGNATURES[index];
  const c = template.content;
  const value = { name: identity.name || c.name, specialty: identity.specialty || c.specialty!, tagline: identity.tagline || c.tagline };
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="quick-dialog">
      <div className="quick-art">
        <ProfileCover content={personalize(c,value)} src={template.hero}/>
        <div className="quick-choices">{SIGNATURES.map((ex,i) => <button key={ex.slug} aria-pressed={index === i} onClick={() => setIndex(i)}>
          <img alt="" src={ex.hero}/>{designs[i].name}</button>)}</div>
      </div>
      <form onSubmit={event => {
        event.preventDefault();
        const parsed = identitySchema.safeParse(identity);
        if (!parsed.success) { setError("이름과 전문 분야, 한 줄 소개를 입력해주세요."); return; }
        try {
          const id = crypto.randomUUID();
          sessionStorage.setItem("modu-" + id,JSON.stringify(parsed.data));
          router.push(exampleEditorHref(template.slug) + "&setup=" + id);
        } catch { setError("브라우저 저장 공간을 사용할 수 없어요. 편집기에서 직접 시작해주세요."); }
      }}>
        <DialogTitle>내 이름으로 미리 보기</DialogTitle>
        <DialogDescription>표지를 고르고 내 소개를 입력해 보세요. 사진과 세부 내용은 편집기에서 바꿀 수 있어요.</DialogDescription>
        {(["name","specialty","tagline"] as const).map((key,i) => <label key={key}>
          {["이름 또는 활동명","전문 분야","한 줄 소개"][i]}
          <input required maxLength={[30,60,80][i]} value={identity[key]} placeholder={c[key]} onChange={event => { setIdentity({...identity, [key]: event.target.value}); setError(""); }} />
        </label>)}
        {error && <p role="alert" className="field-error">{error}</p>}
        <button className="mp-cta" type="submit">편집기로 이어가기 <ArrowRight size={19}/></button>
        <Link href="/dashboard/editor">입력 없이 디자인 고르기</Link>
      </form>
    </DialogContent>
  </Dialog>;
}
