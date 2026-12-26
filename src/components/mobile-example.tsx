import { useState } from "react";
import { ArrowRight, ArrowUpRight, Camera, ChevronRight, Maximize2 } from "lucide-react";
import type { BusinessExample } from "@/lib/examples";
import { initialsFor } from "./profile-cover";

type Props = { example: BusinessExample; show: () => void; start: () => void };

// A short, touchable excerpt. Source images, menu names, products and event
// availability all come from the same document as the full example.
export function MobileExample({ example, show, start }: Props) {
  const { content: c, imageSources, slug } = example;
  const [pick, setPick] = useState(0);
  const [course, setCourse] = useState(false);
  const rows = slug === "cafe" || slug === "trainer" ? c.services : c.projects;
  const selected = rows[pick] ?? rows[0];
  const photo =
    selected?.image ??
    (slug === "cafe" ? c.projects.find((item) => item.title === selected.title)?.image : undefined);
  const image = photo && imageSources[photo.id];
  const events = c.schedule?.slice(0, 2) ?? [];
  const isGift = slug === "florist";
  const isMenu = slug === "cafe" || slug === "trainer";
  return (
    <div className="mx" data-site={slug}>
      <button className="mx-hero" onClick={show} aria-label={example.category + " 사이트 전체 보기"}>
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
      <div className="mx-picker">
        {slug === "diver" ? (
          <>
            <div className="mx-line">
              <strong>강습과 촬영 일정</strong>
              <button onClick={show}>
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
            <p className="mx-status" aria-live="polite">
              {events[pick]?.status === "closed"
                ? "마감된 일정이에요. 다른 날짜를 골라 보세요."
                : events[pick]?.detail}
            </p>
          </>
        ) : (
          <>
            <div className="mx-detail">
              <div className="mx-description" aria-live="polite">
                <span>
                  {slug === "chef"
                    ? course
                      ? selected.meta
                      : "SEASONAL MENU"
                    : isGift
                      ? "FLOWER GIFT"
                      : isMenu
                        ? selected.meta
                        : slug === "interior"
                          ? "RENOVATION"
                          : "PORTFOLIO"}
                </span>
                <strong>{slug === "chef" && !course ? c.headings?.projectsTitle : selected.title}</strong>
                <p>
                  {slug === "chef" && !course
                    ? c.services[0].meta
                    : slug === "chef" || isGift || isMenu
                      ? selected.description
                      : slug === "interior"
                        ? "같은 창, 달라진 저녁 자리"
                        : selected.meta || selected.description}
                </p>
              </div>
              {image && (
                <button className="mx-thumb" onClick={show} aria-label={selected.title + " · 예시 보기"}>
                  <img src={image} alt="" loading="lazy" width={140} height={140} draggable={false} />
                </button>
              )}
            </div>
            {slug === "chef" ? (
              <button
                className="mx-change"
                onClick={() => {
                  setPick(course ? (pick + 1) % 5 : 0);
                  setCourse(true);
                }}
              >
                {!course ? "첫 접시 보기" : pick === 4 ? "첫 접시 다시 보기" : "다음 접시 보기"}{" "}
                {course && <span>{pick + 1} / 5</span>}
                <ArrowRight size={15} />
              </button>
            ) : (
              <div className="mx-pills" role="group" aria-label={example.category + " 예시 선택"}>
                {rows.slice(0, slug === "interior" ? 2 : 3).map((row, i) => (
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
                  <button className="mx-open" onClick={show}>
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
