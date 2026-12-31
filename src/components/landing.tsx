"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, Plus } from "lucide-react";
import type { BusinessExample } from "@/lib/examples";
import { starters } from "@/lib/starter";
import { rootDomain } from "@/lib/domains";
import { MONTHLY_PRICE } from "@/lib/subscription";
import { studioDesigns as designs } from "@/lib/site-structure";
import { GuideButton } from "./guide-button";
import { SiteHeader } from "./site-header";
import { ExamplePreviewDialog, type ExampleItem } from "./example-preview-dialog";
import { CompanyFooter } from "./company-footer";
import { ProfileCover } from "./profile-cover";
import { MobileExample } from "./mobile-example";
import { SiteIdeas } from "@/app/use-cases/site-ideas";
import { MakingDemo } from "./making-demo";
import "./modu.css";
import "./showcase-home.css";

const faq = [
  [
    "코딩을 몰라도 홈페이지를 만들 수 있나요?",
    "네. 마음에 드는 예시를 고르고 Google로 로그인하세요. 편집 화면에서 글자나 사진을 눌러 내 내용으로 바꿀 수 있어요.",
  ],
  [
    "홈페이지 제작과 공개 비용은 얼마인가요?",
    `제작과 비공개 저장은 무료예요. 홈페이지를 공개하려면 카드를 등록하고 정기 결제에 동의해 주세요. 첫 구독은 30일간 무료이며 이후 매월 ${MONTHLY_PRICE}(부가세 포함)이 자동 결제돼요.`,
  ],
  [
    "쇼핑몰을 만들거나 홈페이지에서 결제를 받을 수 있나요?",
    "아니요. 현재 쇼핑몰 제작과 홈페이지 내 결제는 지원하지 않아요. 상품과 가격을 소개하고 문의나 예약 신청을 받을 수 있어요.",
  ],
  [
    "홈페이지 주소를 직접 정할 수 있나요?",
    <>
      네. 처음 공개할 때 ‘my-cafe’를 입력하면 ‘.{rootDomain}’이 붙어 주소가{" "}
      <strong>my-cafe.{rootDomain}</strong>이 돼요. 앞부분은 영문 소문자, 숫자, 하이픈(-)을 조합해 3~30자로 정할 수 있어요.
      공개 후에는 30일에 한 번 바꿀 수 있어요.
    </>,
  ],
  [
    "공개 후에 수정하면 바로 반영되나요?",
    "수정한 내용은 비공개 초안에 자동 저장돼요. ‘공개 내용 업데이트’를 눌러야 방문자에게 바뀐 내용이 보여요. 언제든 홈페이지를 비공개로 돌릴 수도 있어요.",
  ],
] as const;
const collection = starters.map((s) => s.example);
const size = collection.length;

export function Landing({ qrCode }: { qrCode: string }) {
  const [index, setIndex] = useState(0);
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
  return (
    <div className="mp">
      <SiteHeader />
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
            마음에 드는 예시를 골라 보세요.
            <br className="mp-mobile" /> 사진과 글을 바꾸면 내 홈페이지가 돼요.
          </p>
          <div className="mp-entry">
            <GuideButton source={active.slug} mode="industry" className="mp-cta">
              내 업종으로 시작하기 <ArrowRight />
            </GuideButton>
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
            <GuideButton source={active.slug} mode="example">
              이 예시로 시작하기 <ArrowRight size={16} />
            </GuideButton>
          </div>
        </section>

        <SiteIdeas code={qrCode} />
        <MakingDemo />
        <section id="faq" className="mp-wrap mp-faq">
          <h2>자주 묻는 질문</h2>
          <div>
            {faq.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus aria-hidden="true" />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="mp-end">
          <h2>내 이름을 건 첫 사이트</h2>
          <GuideButton source={active.slug} mode="industry" className="mp-cta">
            지금 시작하기 <ArrowUpRight />
          </GuideButton>
        </section>
      </main>
      <CompanyFooter />
      <ExamplePreviewDialog
        example={preview?.site ?? null}
        initialItem={preview?.item}
        onClose={() => setPreview(null)}
        opener={opener}
      />
    </div>
  );
}
