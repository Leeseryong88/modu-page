"use client";

import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, ArrowUpRight, CalendarDays, Check, Copy, FileUser, QrCode } from "lucide-react";
import { GuideButton } from "@/components/guide-button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { highlights, moreIdeas, type SiteIdea, type MoreIdea } from "@/lib/site-ideas";
import { IdeaScene } from "./idea-scene";
import styles from "./ideas.module.css";

const icons = [QrCode, CalendarDays, FileUser];
const groups = ["전체", ...new Set(moreIdeas.map((item) => item.group))];

function Instructions({ idea }: { idea: SiteIdea }) {
  return (
    <ol className={styles.steps} aria-label="활용 순서">
      {idea.steps.map((text, index) => (
        <li key={text}>
          <span aria-hidden="true">{index + 1}</span>
          {text}
        </li>
      ))}
    </ol>
  );
}

function Actions({ idea }: { idea: SiteIdea }) {
  return (
    <div className={styles.actions}>
      <Link className={styles.preview} prefetch={false} href={"/examples/" + idea.slug}>
        예시 보기 <ArrowUpRight size={17} aria-hidden />
      </Link>
      <GuideButton mode="example" source={idea.slug} className={styles.start}>
        이 예시로 시작하기 <ArrowRight size={17} aria-hidden />
      </GuideButton>
    </div>
  );
}

function SampleMessage({ idea }: { idea: SiteIdea }) {
  const [status, setStatus] = useState<"copied" | "failed">();
  const sample = useRef<HTMLParagraphElement>(null);
  const copied = status === "copied";
  async function copy() {
    try {
      await navigator.clipboard.writeText(idea.message);
      setStatus("copied");
    } catch {
      const selection = window.getSelection();
      if (selection && sample.current) selection.selectAllChildren(sample.current);
      setStatus("failed");
    }
  }
  return (
    <div className={styles.sample}>
      <div>
        <strong>안내 문구 예시</strong>
        <button type="button" onClick={copy} aria-live="polite">
          {copied ? <Check size={16} aria-hidden /> : <Copy size={15} aria-hidden />}
          {copied ? "복사했어요" : "문구 복사"}
        </button>
      </div>
      <p ref={sample}>{idea.message}</p>
      {status === "failed" && <small role="status">위 문구를 직접 선택해 복사해 주세요.</small>}
    </div>
  );
}

function MoreGuide({ idea }: { idea: MoreIdea }) {
  return (
    <Dialog>
      <DialogTrigger className={styles.story} data-idea={idea.slug}>
        <span className={styles.picture}>
          <img
            src={`/images/${idea.image}.webp`}
            alt=""
            width="960"
            height="640"
            loading="lazy"
            decoding="async"
          />
        </span>
        <span className={styles.topic}>{idea.label}</span>
        <span className={styles.headline}>
          {idea.title}
          <ArrowUpRight aria-hidden size={22} />
        </span>
      </DialogTrigger>
      <DialogContent className={styles.guide}>
        <p className={styles.topic}>{idea.label}</p>
        <div className={styles.dialogBody} role="region" aria-label="활용 방법" tabIndex={0}>
          <DialogTitle className={styles.title}>{idea.title}</DialogTitle>
          <DialogDescription className={styles.description}>{idea.description}</DialogDescription>
          <Instructions idea={idea} />
          <SampleMessage idea={idea} />
        </div>
        <Actions idea={idea} />
      </DialogContent>
    </Dialog>
  );
}

function Featured({ code }: { code: string }) {
  const [index, setIndex] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const idea = highlights[index];

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const next = {
      ArrowLeft: (index + highlights.length - 1) % highlights.length,
      ArrowRight: (index + 1) % highlights.length,
      Home: 0,
      End: highlights.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setIndex(next);
    tabs.current?.querySelectorAll("button")[next]?.focus();
  }

  return (
    <section className={styles.feature} aria-labelledby="ideas-title">
      <div className={styles.heading}>
        <h1 id="ideas-title">
          홈페이지, 이렇게 써 보세요<span>.</span>
        </h1>
        <div className={styles.tabs} role="tablist" aria-label="추천 활용 사례" ref={tabs} onKeyDown={move}>
          {highlights.map((entry, i) => {
            const Icon = icons[i];
            return (
              <button
                role="tab"
                key={entry.slug}
                aria-selected={i === index}
                id={"usage-" + entry.slug}
                aria-controls="usage-guide"
                tabIndex={i === index ? 0 : -1}
                onClick={() => setIndex(i)}
              >
                <Icon size={18} aria-hidden />
                {entry.label}
              </button>
            );
          })}
        </div>
      </div>
      <div
        role="tabpanel"
        id="usage-guide"
        aria-labelledby={"usage-" + idea.slug}
        className={styles.panel}
        tabIndex={0}
      >
        <IdeaScene key={idea.slug} idea={idea} code={code} />
        <div className={styles.instructions} key={idea.label}>
          <h2 className={styles.title}>{idea.title}</h2>
          <p className={styles.description}>{idea.description}</p>
          <Instructions idea={idea} />
          <details className={styles.writing}>
            <summary>안내 문구 예시</summary>
            <SampleMessage idea={idea} />
          </details>
          <Actions idea={idea} />
        </div>
      </div>
    </section>
  );
}

export function SiteIdeas({ code }: { code: string }) {
  const [filter, setFilter] = useState("전체");
  const results = moreIdeas.filter((idea) => filter === "전체" || idea.group === filter);
  return (
    <main className={styles.main} id="main">
      <Featured code={code} />
      <section aria-labelledby="more-uses">
        <div className={styles.secondary}>
          <h2 id="more-uses">더 많은 활용 아이디어</h2>
          <div className={styles.filters} role="group" aria-label="활용 목적">
            {groups.map((group) => (
              <button key={group} aria-pressed={group === filter} onClick={() => setFilter(group)}>
                {group}
              </button>
            ))}
          </div>
        </div>
        <p className="sr-only" role="status">
          {filter} 활용 사례 {results.length}개
        </p>
        <div className={styles.collection}>
          {results.map((idea) => (
            <MoreGuide key={idea.slug} idea={idea} />
          ))}
        </div>
      </section>
      <Link className={styles.all} href="/examples">
        전체 사이트 예시 둘러보기 <ArrowRight size={18} aria-hidden />
      </Link>
    </main>
  );
}
