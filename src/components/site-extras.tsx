import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import type { SiteContent } from "@/lib/schema";
import type { LiveEditing } from "./business-template";

export function Highlights({rows}:{rows:NonNullable<SiteContent["highlights"]>}) {
  if (!rows.length) return null;
  return <dl className="fo-highlights">{rows.map((row,i)=>
    <div key={i}>
      <dt data-path={`highlights.${i}.label`}>{row.label || "설명"}</dt>
      <dd data-path={`highlights.${i}.value`}>{row.value || "핵심 정보"}</dd>
    </div>)}</dl>;
}

export function Reviews({rows,spotlight,editing}:{
  rows:NonNullable<SiteContent["reviews"]>; spotlight:boolean; editing?:LiveEditing;
}) {
  const [index,setIndex]=useState(0);
  if (!rows.length) return null;
  const active=Math.min(editing?.reviewIndex??index,rows.length-1);
  const move=(step:number)=>(editing?.setReviewIndex??setIndex)((active+step+rows.length)%rows.length);
  return <div className={spotlight?"fo-spotlight":"fo-reviews"}>
    <div className="fo-quotes" aria-live={spotlight?"polite":"off"}>
      {rows.map((row,i)=>spotlight && i!==active ? null :
        <figure key={i} data-path={`reviews.${i}.quote`}>
          <blockquote>{row.quote || "후기 내용을 입력하세요."}</blockquote>
          <figcaption><strong data-path={`reviews.${i}.author`}>{row.author || "작성자"}</strong>
            {row.role && <span data-path={`reviews.${i}.role`}>{row.role}</span>}</figcaption>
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

export function Questions({rows}:{rows:NonNullable<SiteContent["faq"]>}) {
  return <div className="fo-questions">{rows.map((row,i)=>
    <details key={i}>
      <summary data-path={`faq.${i}.question`}>{row.question || "질문을 입력하세요."}<Plus aria-hidden size={21}/></summary>
      <p data-path={`faq.${i}.answer`}>{row.answer || "답변을 입력하세요."}</p>
    </details>)}</div>;
}
