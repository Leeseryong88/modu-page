import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import type { SiteContent } from "@/lib/schema";
import type { LiveEditing } from "./business-template";

export function Highlights({rows,inline}:{rows:NonNullable<SiteContent["highlights"]>;inline?:LiveEditing["inline"]}) {
  if (!rows.length) return null;
  return <dl className="fo-highlights">{rows.map((row,i)=>
    <div key={i}>
      <dt data-path={`highlights.${i}.label`}>{inline?.path === `highlights.${i}.label` ? inline.editor : row.label || "설명"}</dt>
      <dd data-path={`highlights.${i}.value`}>{inline?.path === `highlights.${i}.value` ? inline.editor : row.value || "핵심 정보"}</dd>
    </div>)}</dl>;
}

export function Reviews({rows,spotlight,editing,previewIndex}:{
  rows:NonNullable<SiteContent["reviews"]>; spotlight:boolean; editing?:LiveEditing; previewIndex?:number;
}) {
  const [index,setIndex]=useState(previewIndex ?? 0);
  if (!rows.length) return null;
  const active=Math.min(editing?.reviewIndex??index,rows.length-1);
  const at = (path:string) => editing?.inline?.path === path ? editing.inline.editor : undefined;
  const move=(step:number)=>(editing?.setReviewIndex??setIndex)((active+step+rows.length)%rows.length);
  return <div className={spotlight?"fo-spotlight":"fo-reviews"}>
    <div className="fo-quotes" aria-live={spotlight?"polite":"off"}>
      {rows.map((row,i)=>spotlight && i!==active ? null :
        <figure key={i} data-path={`reviews.${i}.quote`}>
          <blockquote>{at(`reviews.${i}.quote`) ?? (row.quote || "후기 내용을 입력하세요.")}</blockquote>
          <figcaption><strong data-path={`reviews.${i}.author`}>{at(`reviews.${i}.author`) ?? (row.author || "작성자")}</strong>
            {(row.role || at(`reviews.${i}.role`)) && <span data-path={`reviews.${i}.role`}>{at(`reviews.${i}.role`) ?? row.role}</span>}</figcaption>
        </figure>)}
    </div>
    {spotlight && rows.length>1 && <div className="fo-review-nav">
      <button aria-label="이전 후기" onClick={()=>move(-1)}><ArrowLeft size={19}/></button>
      <span>{active+1} / {rows.length}</span>
      <button aria-label="다음 후기" onClick={()=>move(1)}><ArrowRight size={19}/></button>
      {editing && <button onClick={()=>editing.open("reviews",`reviews.${active}.quote`)}>후기 수정</button>}
    </div>}
  </div>;
}

export function Questions({rows,inline,editing,previewIndex}:{editing?:boolean;previewIndex?:number;rows:NonNullable<SiteContent["faq"]>;inline?:LiveEditing["inline"]}) {
  return <div className="fo-questions">{rows.map((row,i)=>
    <details key={i} open={editing || i === previewIndex ? true : undefined}>
      <summary data-path={editing ? undefined : `faq.${i}.question`}>
        {editing ? <span data-path={`faq.${i}.question`}>{inline?.path===`faq.${i}.question`?inline.editor:row.question || "질문을 입력하세요."}</span> : row.question}
        <Plus aria-hidden size={21}/>
      </summary>
      <p data-path={`faq.${i}.answer`}>{inline?.path === `faq.${i}.answer` ? inline.editor : row.answer || (editing && "답변을 입력하세요.")}</p>
    </details>)}</div>;
}
