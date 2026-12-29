"use client";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Bookmark, ChevronDown, Maximize2, RotateCcw } from "lucide-react";
import { type BusinessExample } from "@/lib/examples";
import { collection } from "@/lib/showcase-catalog";
import { type Experience } from "@/lib/experience";
import { starters } from "@/lib/starter";
import { EXAMPLES } from "@/lib/examples";
import { ExampleThumbnail } from "./example-thumbnail";
import { SiteHeader } from "./site-header";
import { CompanyFooter } from "./company-footer";
import { ProfileCover } from "./profile-cover";
import { GuideButton } from "./guide-button";
import { ExamplePreviewDialog } from "./example-preview-dialog";
import "./showcase-gallery.css";

const featured: Experience[] = [
  "chef",
  "florist",
  "diver",
  "director",
  "cafe",
  "trainer",
  "photographer",
  "interior",
];
const choices = [
  ...featured.map(key => {
    const { example, design } = starters.find(item => item.example.slug === key)!;
    return { key, example, design: design.name, mood: collection[key].mood, task: collection[key].primary[0] };
  }),
  ...EXAMPLES.filter(example => !featured.includes(example.slug as Experience)).map(example => ({
    key: example.slug, example, design: "구성", mood: "단정한", task: example.purpose,
  })),
];
const order = choices.map(row => row.key);
const goals: Record<string, string[]> = {
  "예약·주문": ["chef", "florist", "cafe", "workshop"],
  "강습·일정": ["diver", "trainer", "bookclub", "workshop"],
  "작업 소개": ["director", "photographer", "interior", "portfolio"],
  "상담·견적": ["interior", "photographer", "trainer", "director", "lawyer", "professional", "moving"],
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
function toggleSave(key: string) {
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
    .filter((k) => order.includes(k));
  const [onlySaved, filterSaved] = useState(false);
  const [goal, setGoal] = useState("");
  const [industry, setIndustry] = useState("");
  const [mood, setMood] = useState("");
  const [preview, setPreview] = useState<BusinessExample | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const filtered = choices.filter(
    ({ key, mood: m }) =>
      (!onlySaved || saved.includes(key)) &&
      (!industry || industry === key) &&
      (!goal || goals[goal].includes(key)) &&
      (!mood || mood === m),
  );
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
      <SiteHeader />
      <main id="main" className="gx">
        <section className="gx-header">
          <h1>어떤 사이트를 만들고 싶으세요?</h1>
          <p>마음에 드는 예시를 고르고 사진과 글을 바꿔 보세요.</p>
          <GuideButton source="cafe" mode="industry" className="gx-industry" />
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
                {choices.map(({ key, example }) => (
                  <option key={key} value={key}>
                    {example.category}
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
            {filtered.map(({ key, example, design, mood, task }, i) => {
              const savedHere = saved.includes(key);
              return (
                <article key={key} data-example={key}>
                  <div className="gx-picture">
                    <div className="gx-sample" aria-hidden="true" inert>
                      {example.content.experience ? <ProfileCover
                        src={example.hero}
                        content={example.content}
                        priority={i === 0}
                        lazy={i > 1}
                      /> : <ExampleThumbnail example={example} />}
                    </div>
                    <button
                      className="gx-cover"
                      aria-label={example.category + " 사이트 전체 보기"}
                      onClick={(e) => show(example, e.currentTarget)}
                    >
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
                        {mood} {design} · {task}
                      </p>
                    </div>
                    <GuideButton source={example.slug} mode="example" label={"이 예시로 시작하기 · " + example.category} />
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
        example={preview}
        opener={opener}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}
