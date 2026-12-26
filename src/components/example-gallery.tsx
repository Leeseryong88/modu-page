"use client";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Bookmark, Camera, ChevronDown, Maximize2, RotateCcw } from "lucide-react";
import { type BusinessExample } from "@/lib/examples";
import { collection } from "@/lib/showcase-catalog";
import { type Experience } from "@/lib/experience";
import { starters } from "@/lib/starter";
import { SiteHeader } from "./site-header";
import { CompanyFooter } from "./company-footer";
import { ProfileCover } from "./profile-cover";
import { QuickStart } from "./quick-start";
import { ExamplePreviewDialog } from "./example-preview-dialog";
import "./showcase-gallery.css";

const order: Experience[] = [
  "chef",
  "florist",
  "diver",
  "director",
  "cafe",
  "trainer",
  "photographer",
  "interior",
];
const choices = order.map((key) => ({
  key,
  index: starters.findIndex((item) => item.example.slug === key),
  mood: collection[key].mood,
  task: collection[key].primary[0],
}));
const goals: Record<string, Experience[]> = {
  "예약·주문": ["chef", "florist", "cafe"],
  "강습·일정": ["diver", "trainer"],
  "작업 소개": ["director", "photographer", "interior"],
  "상담·견적": ["interior", "photographer", "trainer", "director"],
};
const moods = [...new Set(choices.map((c) => c.mood))];
const storageKey = "modupage.saved-examples.v1";
const changeEvent = "modu-saved-examples";
let temporary: string | undefined;
function savedValue() {
  if (temporary !== undefined) return temporary;
  try {
    return localStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}
function subscribe(change: () => void) {
  window.addEventListener("storage", change);
  window.addEventListener(changeEvent, change);
  return () => {
    window.removeEventListener("storage", change);
    window.removeEventListener(changeEvent, change);
  };
}
function toggleSave(key: Experience) {
  const saved = order.filter((k) => savedValue().split(",").includes(k));
  const next = (saved.includes(key) ? saved.filter((item) => item !== key) : [...saved, key]).join(",");
  try {
    localStorage.setItem(storageKey, next);
    temporary = undefined;
  } catch {
    temporary = next;
  }
  window.dispatchEvent(new Event(changeEvent));
}

export function ExampleGallery() {
  const saved = useSyncExternalStore(subscribe, savedValue, () => "")
    .split(",")
    .filter((k) => order.includes(k as Experience));
  const [onlySaved, filterSaved] = useState(false);
  const [goal, setGoal] = useState("");
  const [industry, setIndustry] = useState("");
  const [mood, setMood] = useState("");
  const [preview, setPreview] = useState<BusinessExample | null>(null);
  const [quick, setQuick] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const filtered = choices.filter(
    ({ key, mood: m }) =>
      (!onlySaved || saved.includes(key)) &&
      (!industry || industry === key) &&
      (!goal || goals[goal].includes(key)) &&
      (!mood || mood === m),
  );
  const indexFor = (slug?: string) =>
    Math.max(
      0,
      starters.findIndex((item) => item.example.slug === slug),
    );
  function start(index: number) {
    setPreview(null);
    setQuick(index);
  }
  function show(example: BusinessExample, trigger: HTMLElement) {
    opener.current = trigger;
    setPreview(example);
  }
  function clear() {
    setMood("");
    setGoal("");
    setIndustry("");
    filterSaved(false);
  }
  const applied = !!(onlySaved || goal || mood || industry);
  return (
    <div className="gallery-shell">
      <SiteHeader onStart={() => start(filtered[0]?.index ?? 0)} />
      <main id="main" className="gx">
        <section className="gx-header">
          <h1>어떤 사이트를 만들고 싶으세요?</h1>
          <p>완성된 예시를 둘러보고 내 사진을 넣어 보세요. 로그인 전에도 비교할 수 있어요.</p>
        </section>
        <div className="gx-filter" aria-label="예시 필터" role="group">
          <div className="gx-goals">
            {["", ...Object.keys(goals)].map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={goal === name}
                onClick={() => setGoal(goal === name ? "" : name)}
              >
                {name || "모든 목적"}
              </button>
            ))}
          </div>
          <div className="gx-tools">
            <label>
              <select value={industry} onChange={(e) => setIndustry(e.target.value)} aria-label="업종">
                <option value="">업종 전체</option>
                {choices.map(({ key, index }) => (
                  <option key={key} value={key}>
                    {starters[index].example.category}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            <label>
              <select value={mood} onChange={(e) => setMood(e.target.value)} aria-label="분위기">
                <option value="">분위기</option>
                {moods.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            <button type="button" aria-pressed={onlySaved} onClick={() => filterSaved(!onlySaved)}>
              <Bookmark size={16} fill={onlySaved ? "currentColor" : "none"} /> 저장 {saved.length}
            </button>
          </div>
        </div>
        <div className="gx-count">
          <span role="status">
            {filtered.length}개 예시
            {temporary !== undefined
              ? " · 이 탭에서만 저장돼요"
              : saved.length > 0
                ? " · 이 브라우저에 저장돼요"
                : " · 가상의 인물과 공간으로 만들었어요"}
          </span>
          {applied && (
            <button onClick={clear}>
              <RotateCcw size={14} />
              초기화
            </button>
          )}
        </div>
        {filtered.length ? (
          <section className="gx-grid" aria-label="홈페이지 예시">
            {filtered.map(({ key, index, mood, task }, i) => {
              const { example, design } = starters[index];
              const savedHere = saved.includes(key);
              return (
                <article key={key} data-example={key}>
                  <div className="gx-picture">
                    <button
                      className="gx-cover"
                      aria-label={example.category + " 사이트 전체 보기"}
                      onClick={(e) => show(example, e.currentTarget)}
                    >
                      <ProfileCover
                        src={example.hero}
                        content={example.content}
                        priority={i === 0}
                        lazy={i > 1}
                      />
                      <span className="gx-open">
                        <Maximize2 size={15} />
                        전체 보기
                      </span>
                    </button>
                    <button
                      className="gx-save"
                      aria-pressed={savedHere}
                      title={savedHere ? "저장 취소" : "이 브라우저에 저장"}
                      aria-label={example.category + " 예시 저장"}
                      onClick={() => toggleSave(key)}
                    >
                      <Bookmark fill={savedHere ? "currentColor" : "none"} size={19} />
                    </button>
                  </div>
                  <div className="gx-info">
                    <div>
                      <h2>
                        <Link href={"/examples/" + key}>
                          {example.category}
                          <ArrowUpRight size={18} />
                        </Link>{" "}
                        <span>{example.content.name}</span>
                      </h2>
                      <p>
                        {mood} {design.name} · {task}
                      </p>
                    </div>
                    <button onClick={() => start(index)} aria-label={example.category + " 내 사진으로 보기"}>
                      <Camera size={16} />내 사진으로 보기
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <div className="gx-empty">
            <h2>{onlySaved && !saved.length ? "저장한 예시가 없어요" : "이 조건에 맞는 예시가 없어요"}</h2>
            <p>
              {onlySaved && !saved.length
                ? "마음에 드는 예시의 책갈피를 누르면 여기서 다시 볼 수 있어요."
                : "다른 업종이나 분위기를 골라 보세요."}
            </p>
            <button onClick={clear}>전체 예시 보기</button>
          </div>
        )}
      </main>
      <CompanyFooter />
      <ExamplePreviewDialog
        guided
        example={preview}
        opener={opener}
        onClose={() => setPreview(null)}
        onTry={() => start(indexFor(preview?.slug))}
      />
      {quick !== null && <QuickStart initial={quick} close={() => setQuick(null)} />}
    </div>
  );
}
