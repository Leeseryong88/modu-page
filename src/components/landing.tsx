"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, Plus } from "lucide-react";
import type { BusinessExample } from "@/lib/examples";
import { starters } from "@/lib/starter";
import { studioDesigns as designs } from "@/lib/site-structure";
import { exampleEditorHref } from "@/lib/start-path";
import { SiteHeader } from "./site-header";
import { ExamplePreviewDialog, type ExampleItem } from "./example-preview-dialog";
import { CompanyFooter } from "./company-footer";
import { ProfileCover } from "./profile-cover";
import { QuickStart } from "./quick-start";
import { MobileExample } from "./mobile-example";
import "./modu.css";
import "./showcase-home.css";

const faq = [
  [
    "웹사이트를 만들어 본 적이 없어도 되나요?",
    "네. ‘내 사진으로 미리보기’를 눌러 사진과 이름을 넣어 보세요. 로그인 전에 내 사진으로 여덟 가지 디자인을 비교할 수 있어요. 편집기에서는 바꾸고 싶은 글이나 사진을 누르면 돼요.",
  ],
  [
    "어떤 내용을 담을 수 있나요?",
    "자기소개, 경력, 서비스, 포트폴리오, 강의 일정, 고객 후기와 자주 묻는 질문을 담을 수 있어요. ‘페이지 구성’에서 보여줄 내용을 고르고 순서를 바꿔보세요.",
  ],
  [
    "사진을 한 번에 여러 장 올릴 수 있나요?",
    "처음 디자인을 비교할 때는 12장, 편집기 보관함에서는 한 번에 60장까지 선택할 수 있어요. 한 장당 30MB까지 가능해요. JPG, PNG, WebP와 아이폰 HEIC·HEIF를 지원해요.",
  ],
  [
    "미리 볼 때 고른 사진은 어디에 저장되나요?",
    "로그인 전에는 이 기기에서만 미리 봐요. 편집기로 이어가면 이 탭에서 한 시간 동안 사진을 다시 열 수 있어요. 초안 만들기를 누르면 보관함에 사진이 올라가고, 공개하기 전까지는 나만 볼 수 있어요.",
  ],
  [
    "강습이나 행사 일정을 어떻게 공유하나요?",
    "편집기에서 일정을 선택해 날짜와 장소, 모집 상태를 채우고 공개하세요. 방문자가 목록과 달력으로 확인하고 신청 링크 또는 문의 양식으로 연락할 수 있어요.",
  ],
  [
    "방문자가 표지에서 바로 예약하거나 문의할 수 있나요?",
    "표지에 있는 버튼을 눌러 문구와 링크를 바꿔보세요. ‘글과 사진’에서 ‘표지 버튼’을 열면 두 개까지 만들 수 있어요. 문의 양식, 일정이나 외부 예약 페이지에 연결할 수 있습니다.",
  ],
  [
    "사이트 주소를 직접 정할 수 있나요?",
    "첫 공개 때 영문 소문자, 숫자, 하이픈을 조합해 3~30자로 정할 수 있어요. 공개 후에는 내 홈페이지 관리에서 30일에 한 번 바꿀 수 있어요. 기존 링크와 QR 코드도 새 주소로 연결돼요.",
  ],
  [
    "홈페이지를 만들려면 결제해야 하나요?",
    "제작과 저장은 무료예요. 처음 공개하려면 구독이 필요해요. 정기결제에 동의하고 결제카드를 등록하면 구독이 시작돼요. 첫 1개월(30일)은 무료이고, 이후 매월 19,800원(부가세 포함)이 자동 결제돼요.",
  ],
  [
    "공개 후에도 수정할 수 있나요?",
    "관리 화면에서 언제든 수정할 수 있어요. 수정한 내용은 초안으로 자동 저장되고, ‘업데이트’를 누르면 방문자에게도 반영됩니다. 필요할 때 비공개로 돌릴 수 있어요.",
  ],
  [
    "전화번호 없이 협업 제안을 받을 수 있나요?",
    "온라인 문의를 켜두면 방문자가 연락처와 내용을 남길 수 있습니다. 로그인한 소유자만 문의함에서 내용을 확인하고 상담 상태와 메모를 관리할 수 있어요.",
  ],
];
const steps = [
  [
    "내 사진으로 디자인 고르기",
    "사진과 이름으로 여덟 가지 표지를 비교하세요. 업종을 입력하면 어울리는 디자인과 구성도 추천해 드려요.",
  ],
  [
    "바꾸고 싶은 곳 누르기",
    "보이는 글과 사진을 눌러 바꾸세요. ‘제작 안내’에서 남은 예시를 찾고 페이지 전체를 볼 수 있어요.",
  ],
  [
    "내 주소로 공개하고 공유하기",
    "방문자 화면을 확인하고 공개하면 링크와 QR 코드가 생겨요. 홍보 이미지로 저장해 SNS에도 올려 보세요.",
  ],
];
const collection = starters.map((s) => s.example);
const size = collection.length;
const pad = (n: number) => String(n).padStart(2, "0");

export function Landing() {
  const [index, setIndex] = useState(0);
  const [quick, setQuick] = useState(false);
  const [preview, setPreview] = useState<{ site: BusinessExample; item?: ExampleItem } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const drag = useRef<number | null>(null);
  const labelTouch = useRef<{ id: number; x: number; y: number } | null>(null);
  const currentCover = useRef<HTMLButtonElement>(null);
  const followCover = useRef(false);
  const active = collection[index];
  function move(direction: number) {
    setIndex((i) => (i + direction + size) % size);
  }
  // Only keyboard moves should transfer focus to a newly selected cover.
  useLayoutEffect(() => {
    if (!followCover.current) return;
    followCover.current = false;
    const target = currentCover.current?.offsetWidth
      ? currentCover.current
      : document.querySelector<HTMLButtonElement>(".mx-hero");
    target?.focus({ preventScroll: true });
  }, [index]);
  function browse(event: KeyboardEvent<HTMLElement>) {
    const { key, target } = event;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!(target instanceof HTMLButtonElement) || (key !== "ArrowLeft" && key !== "ArrowRight")) return;
    const labels = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(".mp-designs button"));
    const focused = labels.indexOf(target);
    const from = focused < 0 ? index : focused;
    const next = (from + (key === "ArrowLeft" ? -1 : 1) + size) % size;
    event.preventDefault();
    followCover.current = target === currentCover.current || !!target.closest(".mx");
    if (focused >= 0) labels[next]?.focus({ preventScroll: true });
    setIndex(next);
  }
  function show(site: BusinessExample, trigger?: HTMLButtonElement, item?: ExampleItem) {
    opener.current = trigger ?? (document.activeElement as HTMLElement);
    setPreview({ site, item });
  }
  function start() {
    setPreview(null);
    setQuick(true);
  }
  return (
    <div className="mp">
      <SiteHeader onStart={start} />
      <main id="main">
        <section className="mp-intro">
          <h1>
            내 이름이 <br className="mp-title-break" />
            <span>
              브랜드
              <svg viewBox="0 0 220 22" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M2 17C45 4 139 -2 217 9C218 10 219 12 217 13C151 8 78 10 6 22Z"
                  fill="currentColor"
                />
              </svg>
            </span>
            가 되는 곳
          </h1>
          <p>
            사진과 글만 바꾸면 완성되는 나만의 홈페이지.
            <br className="mp-mobile" /> 가입 전에 내 사진으로 먼저 확인해 보세요.
          </p>
          <div className="mp-entry">
            <button className="mp-cta" onClick={start}>
              내 사진으로 미리보기 <ArrowRight />
            </button>
            <Link href="/examples">
              완성된 사이트 둘러보기 <ArrowUpRight size={17} />
            </Link>
          </div>
        </section>
        <section
          className="mp-show"
          id="examples"
          aria-label="전문가 사이트 미리보기"
          aria-roledescription="캐러셀"
          onKeyDown={browse}
        >
          <div
            className="mp-track"
            onPointerDown={(e) => {
              drag.current = e.clientX;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onPointerUp={(e) => {
              if (drag.current !== null && Math.abs(e.clientX - drag.current) > 40) {
                move(e.clientX < drag.current ? 1 : -1);
              }
            }}
            onClickCapture={(e) => {
              if (drag.current !== null && e.detail && Math.abs(e.clientX - drag.current) > 40) {
                e.preventDefault();
                e.stopPropagation();
              }
              drag.current = null;
            }}
          >
            {collection.map((item, i) => {
              const position = ((i - index + size + 1) % size) - 1;
              if (position > 1) return null;
              return (
                <button
                  key={item.slug}
                  className="mp-scene"
                  data-pos={position}
                  tabIndex={position ? -1 : 0}
                  ref={position ? undefined : currentCover}
                  aria-label={position ? `${item.category} 표지 선택` : `${item.category} 사이트 전체 보기`}
                  onClick={() => (position ? move(position) : show(item))}
                >
                  <ProfileCover content={item.content} src={item.hero} priority={i === 0} />
                  {!position && (
                    <span className="mp-zoom">
                      <Maximize2 size={17} /> 전체 보기
                    </span>
                  )}
                </button>
              );
            })}
            <MobileExample
              key={active.slug}
              example={active}
              show={(button, item) => show(active, button, item)}
              start={start}
            />
            <button className="mp-prev" aria-label="이전 표지" onClick={() => move(-1)}>
              <ChevronLeft />
            </button>
            <button className="mp-next" aria-label="다음 표지" onClick={() => move(1)}>
              <ChevronRight />
            </button>
          </div>
          <div className="mp-caption">
            <div className="mp-designs" role="group" aria-label="디자인 선택">
              {designs.map((d, i) => (
                <button
                  key={d.id}
                  aria-pressed={i === index}
                  onPointerDown={(event) => {
                    labelTouch.current =
                      event.isPrimary && event.pointerType === "touch"
                        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
                        : null;
                  }}
                  onPointerCancel={() => {
                    labelTouch.current = null;
                  }}
                  onPointerUp={(event) => {
                    // Mobile browsers can suppress the first click after a swipe.
                    // A short tap and its optional click select the same index.
                    const start = labelTouch.current;
                    labelTouch.current = null;
                    if (start?.id !== event.pointerId) return;
                    const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect();
                    const { clientX: x, clientY: y } = event;
                    if (x < left || x > right || y < top || y > bottom) return;
                    if (Math.hypot(x - start.x, y - start.y) <= 10) setIndex(i);
                  }}
                  onClick={() => setIndex(i)}
                >
                  {collection[i].category}
                  <small>{d.name}</small>
                </button>
              ))}
            </div>
            <button onClick={() => show(active)} aria-live="polite">
              {active.category} 전체 보기 <ArrowUpRight size={17} />
            </button>
            <Link href={exampleEditorHref(active.slug, true)}>
              이 예시로 시작하기 <ArrowRight size={16} />
            </Link>
          </div>
        </section>

        <section id="how-it-works" className="mp-steps">
          <div className="mp-wrap">
            <div className="mp-process">
              <h2>
                첫 소개부터 공개까지
                <br />세 단계로 끝내세요.
              </h2>
              <ol>
                {steps.map(([title, desc], i) => (
                  <li key={title}>
                    <span>{pad(i + 1)}</span>
                    <div>
                      <strong>{title}</strong>
                      <p>{desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <button className="mp-cta" onClick={start}>
                내 사진으로 미리 보기 <ArrowRight />
              </button>
            </div>
            <div className="mp-print">
              <ProfileCover content={collection[2].content} src={collection[2].hero} />
              <div>
                <b>Selected Work</b>
                <div>
                  {collection[2].content.projects.slice(0, 3).map((p) => (
                    <img
                      loading="lazy"
                      key={p.id}
                      alt={p.title}
                      src={collection[2].imageSources[p.image!.id]}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
        <section id="faq" className="mp-wrap mp-faq">
          <h2>자주 묻는 질문</h2>
          <div>
            {faq.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="mp-end">
          <h2>내 이름을 건 첫 사이트</h2>
          <button className="mp-cta" onClick={start}>
            지금 시작하기 <ArrowUpRight />
          </button>
        </section>
      </main>
      <CompanyFooter />
      <ExamplePreviewDialog
        guided
        example={preview?.site ?? null}
        initialItem={preview?.item}
        onClose={() => setPreview(null)}
        opener={opener}
        onTry={start}
      />
      {quick && <QuickStart initial={index} close={() => setQuick(false)} />}
    </div>
  );
}
