import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { ArrowRight, ArrowUpRight, Camera, ChevronRight, Maximize2 } from "lucide-react";
import type { BusinessExample } from "@/lib/examples";
import type { ExampleItem } from "./example-preview-dialog";
import { initialsFor } from "./profile-cover";

type Props = {
  example: BusinessExample;
  show: (button: HTMLButtonElement, item?: ExampleItem) => void;
  start: () => void;
};

// Short captions for the small home card only. The full example and a new
// user's starting content keep their original descriptions.
const captions: Record<string, string> = {
  "만드는 사람의 초상": "작업실에서 만난 표정과 손짓.",
  "손끝에 남은 흙": "물레가 멈추기 직전의 순간.",
  "빛과 구조 사이": "햇빛이 그리는 건물의 선과 깊이.",
  "1:1 퍼스널 트레이닝": "기본 동작부터 주간 운동 계획까지.",
  "모닝 모빌리티": "출근 전, 어깨와 골반을 부드럽게.",
  "4주 루틴 코칭": "매주 기록을 보며 운동을 조절해요.",
  "숯불에 구운 소고기": "천천히 익힌 대파와 육즙 소스.",
  플랫화이트: "진한 커피 위에 부드러운 우유 거품.",
  "빛을 들인 다이닝": "식탁 위로 옮긴 둥근 조명.",
  "공사 전의 빈방": "낡은 마루와 천장 한가운데 달린 조명.",
};

// A short, touchable excerpt. Source images, menu names, products and event
// availability all come from the same document as the full example.
export function MobileExample({ example, show, start }: Props) {
  const { content: c, imageSources, slug } = example;
  const [pick, setPick] = useState(0);
  const [course, setCourse] = useState(false);
  const isMenu = slug === "cafe" || slug === "trainer";
  const isGift = slug === "florist";
  const isChef = slug === "chef";
  const rows = (isMenu ? c.services : c.projects).slice(0, isChef ? 5 : slug === "interior" ? 2 : 3);
  const selected = rows[pick] ?? rows[0];
  const photo =
    selected?.image ??
    (slug === "cafe" ? c.projects.find((item) => item.title === selected.title)?.image : undefined);
  const image = photo && imageSources[photo.id];
  const events = c.schedule?.slice(0, 2) ?? [];
  const details = rows.map((row) => ({
    label:
      isChef || isMenu ? row.meta : isGift ? "FLOWER GIFT" : slug === "interior" ? "RENOVATION" : "PORTFOLIO",
    title: row.title,
    text: captions[row.title] ?? (isChef || isGift || isMenu ? row.description : row.meta || row.description),
  }));
  if (isChef)
    details.unshift({
      label: "SEASONAL MENU",
      title: c.headings?.projectsTitle || "저녁 코스",
      text: c.services[0]?.meta ?? "",
    });
  const active = isChef ? (course ? pick + 1 : 0) : pick;
  function openDetail(event: MouseEvent<HTMLButtonElement>) {
    const row = slug === "diver" ? events[pick] : selected;
    show(
      event.currentTarget,
      row && {
        section: slug === "diver" ? "schedule" : isMenu ? "services" : "projects",
        id: row.id,
      },
    );
  }
  function choose(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"),
    );
    const current = buttons.findIndex((button) => button === event.target);
    if (current < 0) return;
    // Leave the outer carousel on this business while moving between products.
    event.preventDefault();
    const next = (current + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    setPick(next);
    buttons[next].focus({ preventScroll: true });
  }
  return (
    <div className="mx" data-site={slug}>
      <button
        className="mx-hero"
        onClick={(e) => show(e.currentTarget)}
        aria-label={example.category + " 사이트 전체 보기"}
      >
        <img src={example.hero} alt="" width={640} height={400} draggable={false} />
        <span className="mx-brand" aria-hidden="true">
          {(
            { florist: "Fleurs", interior: "ONGYEOL", cafe: "MORO", photographer: "ONYU" } as Record<
              string,
              string
            >
          )[slug] ?? initialsFor(c.name, c.designVersion)}
        </span>
        <span className="mx-full">
          <Maximize2 size={14} /> 전체 보기
        </span>
        <span className="mx-heading">
          <strong>{c.name}</strong>
          <span>
            {slug === "chef"
              ? "서준의 프라이빗 다이닝"
              : slug === "diver"
                ? "제주 프리다이빙 · 수중 촬영"
                : isGift
                  ? "계절을 담은 꽃 선물"
                  : example.purpose}
          </span>
        </span>
      </button>
      <div className="mx-picker" onKeyDown={choose}>
        {slug === "diver" ? (
          <>
            <div className="mx-line">
              <strong>강습과 촬영 일정</strong>
              <button onClick={openDetail}>
                모두 보기 <ChevronRight size={15} />
              </button>
            </div>
            {events.map((event, i) => (
              <button className="mx-date" key={event.id} aria-pressed={pick === i} onClick={() => setPick(i)}>
                <b>{event.date.slice(5).replace("-", ".")}</b>
                <span>
                  {event.title}
                  <small>{event.start ? event.start + " – " + event.end : "종일"}</small>
                </span>
                <em>{event.status === "closed" ? "마감" : "모집 중"}</em>
              </button>
            ))}
            <div className="mx-stack" aria-live="polite" aria-atomic="true">
              {events.map((event, i) => (
                <p key={event.id} className="mx-status" aria-hidden={i !== pick || undefined}>
                  {event.status === "closed" ? "마감된 일정이에요. 다른 날짜를 골라 보세요." : event.detail}
                </p>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="mx-detail">
              <div className="mx-stack" aria-live="polite" aria-atomic="true">
                {details.map((item, i) => (
                  <div className="mx-description" key={i} aria-hidden={i !== active || undefined}>
                    <span>{item.label}</span>
                    <strong>{item.title}</strong>
                    <p>{item.text}</p>
                  </div>
                ))}
              </div>
              {image && (
                <button
                  className="mx-thumb"
                  onClick={openDetail}
                  aria-label={selected.title + " · 자세히 보기"}
                >
                  <img src={image} alt="" loading="lazy" width={140} height={140} draggable={false} />
                </button>
              )}
            </div>
            {isChef ? (
              <button
                className="mx-change"
                onClick={() => {
                  setPick(course ? (pick + 1) % rows.length : 0);
                  setCourse(true);
                }}
              >
                {!course ? "첫 접시 보기" : pick === rows.length - 1 ? "첫 접시 다시 보기" : "다음 접시 보기"}{" "}
                {course && (
                  <span>
                    {pick + 1} / {rows.length}
                  </span>
                )}
                <ArrowRight size={15} />
              </button>
            ) : (
              <div className="mx-pills" role="group" aria-label={example.category + " 예시 선택"}>
                {rows.map((row, i) => (
                  <button key={row.id} onClick={() => setPick(i)} aria-pressed={i === pick}>
                    {isGift || slug === "interior"
                      ? row.meta
                      : slug === "cafe"
                        ? row.title
                        : slug === "trainer"
                          ? ["개인", "그룹", "4주 코칭"][i]
                          : "0" + (i + 1)}
                  </button>
                ))}
                {!(isGift || isMenu) && (
                  <button className="mx-open" onClick={openDetail}>
                    작업 보기
                    <ArrowUpRight size={14} />
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
      <div className="mx-try">
        <span>
          예시 체험<small>사진은 이 기기에서만 보여요</small>
        </span>
        <button onClick={start}>
          <Camera size={16} /> 내 사진으로 보기
        </button>
      </div>
    </div>
  );
}
