"use client";
import { ArrowDown, ArrowUp, ChevronRight, Crop, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { INDUSTRIES, type HeadingKey, type SiteContent, type SiteImage } from "@/lib/schema";
import { businessCopy, contactCopy, isBusiness } from "@/lib/business-copy";
import {
  illustrationFor,
  kindFor,
  labelFor,
  navigationFor,
  sectionOrder,
  sectionsFor,
  sectionView,
  type SitePart,
} from "@/lib/site-structure";
import { mediaUrl } from "@/lib/media";
import type { ImageTarget } from "@/lib/image-layout";
import { updateSection, photoCount } from "@/lib/section-edit";
import { SectionLayout, type ChangeSite } from "./site-builder";
import { ScheduleEditor } from "./schedule-editor";
import { experiences, experienceKeys, type Experience } from "@/lib/experience";
import type { BadgeFor } from "./guide-panels";
import { careerFields, requiredForPublication } from "@/lib/editor-guide";
import { ComparisonPicker } from "./comparison-picker";

export type MediaTools = {
  pick: (target: ImageTarget | null, label: string) => void;
  crop: (target: ImageTarget, image: SiteImage) => void;
};

export function ContentPanel({
  content,
  ownerId,
  part: id,
  change: global,
  jump: go,
  media,
  disabled,
  issues,
  guided = false,
  industry,
  badge,
}: {
  badge?: BadgeFor;
  guided?: boolean;
  industry?: string;
  content: SiteContent;
  ownerId: string;
  part: SitePart;
  change: ChangeSite;
  jump: (p: SitePart, path?: string) => void;
  media: MediaTools;
  disabled: boolean;
  issues: { path: string; message: string }[];
}) {
  const nav = navigationFor(content);
  const c = sectionView(content, id);
  const part = kindFor(content, id);
  const change: ChangeSite = (update) => global((old) => updateSection(old, id, update));
  function jump(p: SitePart, path?: string) {
    go(p === part ? id : p, path);
  }
  const isHidden = id !== "hero" && nav.hidden.includes(id);
  const copy = businessCopy(c.industry);
  const contact = contactCopy(c);
  const business = isBusiness(c.industry);
  function input(
    path: string,
    label: string,
    value: string | undefined,
    max: number,
    onValue: (v: string) => void,
    placeholder = "",
    rows = 0,
  ) {
    const blockIndex = content.blocks?.findIndex((b) => b.id === id) ?? -1;
    const error = issues.find(
      (i) => i.path === (blockIndex === -1 ? path : `blocks.${blockIndex}.data.${path}`),
    )?.message;
    const required = guided && requiredForPublication(path);
    const props = {
      "data-field": path,
      "aria-required": required || undefined,
      "aria-label": label,
      inputMode:
        path === "phone"
          ? ("tel" as const)
          : path === "email"
            ? ("email" as const)
            : path === "kakao" || path.endsWith(".url")
              ? ("url" as const)
              : undefined,
      placeholder,
      maxLength: max,
      value: value ?? "",
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onValue(e.target.value),
    };
    return (
      <label className="cp-field" key={path}>
        <span>
          {label}
          {required && <small> 필수</small>}
          {guided && path === "heroTitle" && !value?.trim() && <small className="gs-optional">선택</small>}
          {guided && path === "heroTitle" && c.name && !c.heroTitle && (
            <small className="gs-optional">이름과 같이 표시 중</small>
          )}
          {guided && /^(subtitle|specialty|phone|email|address|businessInfo|kakao|hours)$/.test(path) && (
            <small className="gs-optional">선택</small>
          )}
          {badge?.(id, path, value)}
        </span>
        {rows ? <textarea {...props} rows={rows} /> : <input {...props} />}
        {error && <small className="field-error">{error}</small>}
      </label>
    );
  }
  function field(
    key:
      | "name"
      | "subtitle"
      | "email"
      | "businessInfo"
      | "specialty"
      | "region"
      | "tagline"
      | "about"
      | "hours"
      | "phone"
      | "address"
      | "kakao",
    title: string,
    max: number,
    hint = "",
    rows = 0,
  ) {
    return input(key, title, c[key], max, (v) => change((old) => ({ ...old, [key]: v })), hint, rows);
  }
  function heading(key: HeadingKey, title: string, placeholder: string, max = 60, rows = 0) {
    return input(
      "headings." + key,
      title,
      c.headings?.[key] ?? placeholder,
      max,
      (v) => change((old) => ({ ...old, headings: { ...old.headings, [key]: v } })),
      placeholder,
      rows,
    );
  }
  function photo(
    target: ImageTarget,
    label: string,
    image: SiteImage | null | undefined,
    remove?: () => void,
    path: string = target,
  ) {
    return (
      <div className="cp-photo">
        <button
          type="button"
          data-field={path}
          data-placement={target}
          onClick={() => media.pick(target, label)}
        >
          {image ? <img src={mediaUrl(ownerId, image) + "?size=thumb"} alt="" /> : <ImagePlus size={21} />}
          <span>
            {label} {image ? "교체" : "추가"}
            {guided && (requiredForPublication(path) || (path === "hero" && !c.textCover && !image)) && (
              <small> 필수</small>
            )}
            {badge?.(id, path, image)}
          </span>
          <ChevronRight size={15} />
        </button>
        {image && (
          <button
            aria-label={label + " 구도 조절"}
            title="구도 조절"
            onClick={() => media.crop(target, image)}
          >
            <Crop size={16} />
          </button>
        )}
        {remove && image && (
          <button aria-label={label + " 삭제"} title="삭제" onClick={remove}>
            <X size={16} />
          </button>
        )}
      </div>
    );
  }
  function illustration(key: "about" | "career" | "schedule") {
    return photo(
      key,
      "섹션 사진",
      illustrationFor(c, c.sectionPhotos?.[key], { about: 0, career: 1, schedule: 2 }[key]),
      () => change((old) => ({ ...old, sectionPhotos: { ...old.sectionPhotos, [key]: null } })),
      "sectionPhotos." + key,
    );
  }
  function tools(
    key: "projects" | "services" | "career" | "links" | "reviews" | "faq" | "actions" | "highlights",
    i: number,
  ) {
    const count = c[key]?.length ?? 0;
    const itemLabel = i + 1 + "번째 항목 ";
    function move(offset: number) {
      if (!offset && !window.confirm("초안에서 이 항목을 삭제할까요?")) return;
      change((old) => {
        if (key === "projects" && !offset) {
          const removed = old.projects[i]?.id;
          const projects = old.projects
            .filter((_, index) => index !== i)
            .map((item) => {
              if (!removed || item.beforeId !== removed) return item;
              const copy = { ...item };
              delete copy.beforeId;
              return copy;
            });
          return { ...old, projects };
        }
        const rows = [...(old[key] ?? [])];
        const [row] = rows.splice(i, 1);
        if (offset) rows.splice(i + offset, 0, row);
        return { ...old, [key]: rows };
      });
      if (offset)
        jump(
          part,
          key +
            "." +
            (i + offset) +
            "." +
            {
              links: "label",
              actions: "label",
              reviews: "quote",
              faq: "question",
              highlights: "value",
              projects: "title",
              services: "title",
              career: "title",
            }[key],
        );
    }
    return (
      <div className="cp-actions">
        <button disabled={!i} aria-label={itemLabel + "위로"} onClick={() => move(-1)}>
          <ArrowUp />
        </button>
        <button disabled={i === count - 1} aria-label={itemLabel + "아래로"} onClick={() => move(1)}>
          <ArrowDown />
        </button>
        <button aria-label={itemLabel + "삭제"} onClick={() => move(0)}>
          <Trash2 />
          삭제
        </button>
      </div>
    );
  }
  function add(name: string, update: (old: SiteContent) => SiteContent, path: string) {
    return (
      <button
        className="cp-add"
        onClick={() => {
          change(update);
          jump(part, path);
        }}
      >
        <Plus size={16} />
        {name}
      </button>
    );
  }
  // Keep the controls needed for this step in the first screen on a phone.
  // Clicking a title on the canvas will still open and focus the matching field.
  function sectionTitles() {
    switch (part) {
      case "reviews":
        return (
          <>
            {heading("reviewsTitle", "후기 제목", "함께한 분들의 이야기")}
            {heading("reviewsIntro", "소개 문구", "", 300, 2)}
          </>
        );
      case "faq":
        return (
          <>
            {heading("faqTitle", "제목", "자주 묻는 질문")}
            {heading("faqIntro", "소개 문구", "", 300, 2)}
          </>
        );
      case "career":
        return (
          <>
            {heading("careerTitle", "경력 제목", "경력과 활동")}
            {heading("careerIntro", "소개 문구", "", 300, 2)}
          </>
        );
      case "services":
        return (
          <>
            {heading("servicesKicker", "작은 제목", "SERVICES", 30)}
            {heading("servicesTitle", "제목", copy.servicesTitle)}
            {heading("servicesIntro", "소개 문구", "", 300, 3)}
          </>
        );
      case "projects":
        return (
          <>
            {heading("projectsKicker", "작은 제목", "SELECTED WORK", 30)}
            {heading("projectsTitle", "제목", copy.projects)}
            {heading("projectsIntro", "소개 문구", "", 300, 3)}
          </>
        );
      case "contact":
        return (
          <>
            {heading("contactTitle", "문의 제목", contact.contactTitle, 80, 2)}
            {heading("contactIntro", "안내 문구", contact.contactIntro, 200, 3)}
          </>
        );
      default:
        return null;
    }
  }
  const titles = sectionTitles();
  const career = c.career ?? [];
  const { actions = [], highlights = [], reviews = [], faq = [] } = c;
  const targets = sectionsFor(content, false);
  const careerCopy = careerFields(id === "career" ? industry : undefined);
  return (
    <fieldset className="content-panel" disabled={disabled}>
      {!guided && (
        <label className="cp-select">
          편집할 내용
          <select aria-label="편집할 내용" value={id} onChange={(e) => go(e.target.value as SitePart)}>
            <option value="hero">표지 · 기본 정보</option>
            {sectionOrder(content).map((k) => (
              <option key={k} value={k}>
                {labelFor(content, k)}
                {nav.hidden.includes(k) ? " · 숨김" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {isHidden && (
        <div className="sidebar-private">
          이 영역은 나에게만 보여요.
          <button
            onClick={() =>
              global((old) => ({
                ...old,
                navigation: { ...nav, hidden: nav.hidden.filter((k) => k !== id) },
              }))
            }
          >
            다시 표시하기
          </button>
        </div>
      )}
      <SectionLayout part={part} id={id} c={c} change={change} global={global} />
      {!guided && titles}
      {part === "hero" && (
        <>
          {photo("hero", "대표 사진", c.hero, () => change((o) => ({ ...o, hero: null, textCover: true })))}
          {!c.hero && c.coverArt && (
            <button
              type="button"
              className="cp-remove-cover-art"
              onClick={() =>
                change((o) => {
                  const next = { ...o, textCover: true };
                  delete next.coverArt;
                  return next;
                })
              }
            >
              표지 그림 빼고 글만 남기기
            </button>
          )}
          {!c.hero && !c.coverArt && (
            <label className="cp-check">
              <input
                type="checkbox"
                checked={!!c.textCover}
                onChange={() => change((o) => ({ ...o, textCover: !o.textCover }))}
              />
              사진 없이 글로 시작하기
            </label>
          )}
          {field(
            "name",
            guided ? "홈페이지 이름" : business ? "상호" : "이름 · 활동명",
            30,
            business ? "가게나 회사 이름" : "이름을 입력하세요",
          )}
          {input(
            "heroTitle",
            "대표 제목",
            c.heroTitle ?? c.name,
            60,
            (value) => change((old) => ({ ...old, heroTitle: value })),
            "비워 두면 홈페이지 이름을 사용해요.",
          )}
          {c.heroTitle && (
            <button
              type="button"
              className="cp-use-name"
              onClick={() => {
                change((old) => {
                  const next = { ...old };
                  delete next.heroTitle;
                  return next;
                });
              }}
            >
              홈페이지 이름을 제목으로 사용
            </button>
          )}
          {field(
            "specialty",
            business ? "표지에 표시할 업종" : "직업 · 전문 분야",
            60,
            business ? c.industry : "예를 들어 푸드 디렉터",
          )}
          {field("tagline", "한 줄 소개", 80, "어떤 일을 하나요?", 2)}
          {field("subtitle", "부제목", 100, "필요한 경우 짧은 부제목을 더해 보세요.", 2)}
          <details className="cp-group">
            <summary>글 정렬과 사진 밝기</summary>
            <label className="cp-field">
              <span>글 정렬</span>
              <select
                value={c.heroAlign ?? ""}
                aria-label="글 정렬"
                onChange={(e) => {
                  const value = e.target.value as SiteContent["heroAlign"];
                  change((old) => ({ ...old, heroAlign: value || undefined }));
                }}
              >
                <option value="">원래 정렬</option>
                <option value="left">왼쪽</option>
                <option value="center">가운데</option>
                <option value="right">오른쪽</option>
              </select>
            </label>
            <label className="cp-field">
              <span>사진 어둡게 · {c.heroShade ?? 0}%</span>
              <input
                type="range"
                min="0"
                max="80"
                step="5"
                value={c.heroShade ?? 0}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  change((old) => ({ ...old, heroShade: value }));
                }}
              />
            </label>
          </details>
          <label className="cp-field">
            <span>페이지 용도{guided && <small> 필수</small>}</span>
            <select
              aria-label="페이지 용도"
              aria-required={guided || undefined}
              data-field="industry"
              value={c.industry}
              onChange={(event) => {
                const industry = event.target.value as SiteContent["industry"];
                change((old) => ({ ...old, industry }));
              }}
            >
              <option value="">선택해주세요</option>
              {INDUSTRIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          {field("region", copy.region, 50, business ? "예를 들어 서울 연남동" : "예를 들어 서울, 온라인")}
          <details className="cp-group cp-experience">
            <summary>업종별 기능 · {c.experience ? experiences[c.experience].label : "기본"}</summary>
            <label className="cp-field">
              <span>서비스 선택과 문의</span>
              <select
                value={c.experience ?? ""}
                onChange={(e) => {
                  const value = e.target.value as Experience | "";
                  change((o) => {
                    const next = { ...o };
                    if (value) next.experience = value;
                    else delete next.experience;
                    return next;
                  });
                }}
              >
                <option value="">기본 문의</option>
                {experienceKeys.map((key) => (
                  <option key={key} value={key}>
                    {experiences[key].label} · {experiences[key].action}
                  </option>
                ))}
              </select>
            </label>
            <p>
              방문자가 고른 항목을 문의 양식에 담아요. 셰프와 꽃집은 갤러리 앞부분에서 코스나 꽃 선물도 고를
              수 있어요.
            </p>
          </details>
          {photo("logo", "로고", c.logo, () => change((old) => ({ ...old, logo: null })))}
          <details className="cp-group">
            <summary>표지 버튼 · {actions.length}개</summary>
            <p>최대 2개까지 만들 수 있어요. 버튼을 모두 지우면 기본 버튼이 표시됩니다.</p>
            {actions.map((row, i) => {
              const update = (next: typeof row) =>
                change((o) => ({ ...o, actions: o.actions?.map((item, k) => (i === k ? next : item)) }));
              const unavailable = row.target !== "external" && !targets.includes(row.target);
              return (
                <details key={i} className="cp-row">
                  <summary>
                    {row.label || "새 버튼"}
                    {unavailable ? " · 연결 확인" : ""}
                  </summary>
                  {input(
                    `actions.${i}.label`,
                    "버튼 이름",
                    row.label,
                    24,
                    (label) => update({ ...row, label }),
                    "체험 상담 신청",
                  )}
                  <label className="cp-field">
                    <span>누르면 이동할 곳</span>
                    <select
                      data-field={`actions.${i}.target`}
                      value={row.target}
                      onChange={(e) =>
                        update({ label: row.label, target: e.target.value as typeof row.target })
                      }
                    >
                      {unavailable && (
                        <option value={row.target} disabled>
                          숨김 또는 내용 없음
                        </option>
                      )}
                      {targets.map((key) => (
                        <option key={key} value={key}>
                          {labelFor(content, key)}
                        </option>
                      ))}
                      <option value="external">외부 링크로 이동</option>
                    </select>
                  </label>
                  {unavailable && <p>연결할 메뉴가 숨겨져 있거나 비어 있어 이 버튼은 공개되지 않아요.</p>}
                  {row.target === "external" &&
                    input(
                      `actions.${i}.url`,
                      "외부 링크",
                      row.url,
                      1200,
                      (url) => update({ ...row, url }),
                      "https://",
                    )}
                  {tools("actions", i)}
                </details>
              );
            })}
            {actions.length < 2 &&
              add(
                "표지 버튼 추가",
                (o) => ({ ...o, actions: [...(o.actions ?? []), { label: "", target: "contact" }] }),
                `actions.${actions.length}.label`,
              )}
          </details>
          <details className="cp-group">
            <summary>핵심 정보 · {highlights.length}개</summary>
            <p>경력, 수업 시간, 활동 지역처럼 중요한 정보를 표지 아래에 최대 4개까지 보여주세요.</p>
            {highlights.map((row, i) => {
              const set = (key: keyof typeof row) => (v: string) =>
                change((o) => ({
                  ...o,
                  highlights: o.highlights?.map((item, k) => (i === k ? { ...item, [key]: v } : item)),
                }));
              return (
                <details key={i} className="cp-row">
                  <summary>
                    {row.value || "새 정보"} {row.label}
                  </summary>
                  {input(`highlights.${i}.value`, "강조할 내용", row.value, 20, set("value"), "50분")}
                  {input(`highlights.${i}.label`, "설명", row.label, 36, set("label"), "개인 수업")}
                  {tools("highlights", i)}
                </details>
              );
            })}
            {highlights.length < 4 &&
              add(
                "핵심 정보 추가",
                (o) => ({ ...o, highlights: [...(o.highlights ?? []), { value: "", label: "" }] }),
                `highlights.${highlights.length}.value`,
              )}
          </details>
          {!guided && (
            <button className="cp-next" onClick={() => jump(targets[0] ?? "about")}>
              다음 내용 편집하기 <ChevronRight size={17} />
            </button>
          )}
        </>
      )}
      {part === "about" && (
        <>
          {!guided && heading("aboutKicker", "작은 제목", "ABOUT", 30)}
          {heading("aboutTitle", "소개 제목", copy.about)}
          {field("about", "소개글", 1000, "어떻게 시작했나요? 어떤 사람과 어떤 방식으로 일하나요?", 8)}
          {illustration("about")}
          {guided && heading("aboutKicker", "작은 제목", "ABOUT", 30)}
        </>
      )}
      {part === "reviews" && (
        <>
          <p className="cp-note">
            공개에 동의한 실제 후기만 등록해 주세요. 이름은 별명이나 이니셜로 표시해도 돼요.
          </p>
          {reviews.map((row, i) => {
            const set = (key: keyof typeof row) => (v: string) =>
              change((o) => ({
                ...o,
                reviews: o.reviews?.map((item, k) => (i === k ? { ...item, [key]: v } : item)),
              }));
            return (
              <details key={i} className="cp-row">
                <summary>
                  {row.author || "새 후기"} {row.role}
                </summary>
                {input(
                  `reviews.${i}.quote`,
                  "후기 내용",
                  row.quote,
                  450,
                  set("quote"),
                  "함께한 경험을 적어주세요.",
                  5,
                )}
                {input(`reviews.${i}.author`, "작성자", row.author, 45, set("author"), "이름 또는 별명")}
                {input(
                  `reviews.${i}.role`,
                  "한 줄 정보 (선택)",
                  row.role,
                  60,
                  set("role"),
                  "수업명, 프로젝트, 직함 등",
                )}
                {tools("reviews", i)}
              </details>
            );
          })}
          {reviews.length < 12 &&
            add(
              "후기 추가",
              (o) => ({ ...o, reviews: [...(o.reviews ?? []), { author: "", role: "", quote: "" }] }),
              `reviews.${reviews.length}.quote`,
            )}
        </>
      )}
      {part === "faq" && (
        <>
          {faq.map((row, i) => {
            const set = (key: keyof typeof row) => (v: string) =>
              change((o) => ({
                ...o,
                faq: o.faq?.map((item, k) => (i === k ? { ...item, [key]: v } : item)),
              }));
            return (
              <details key={i} className="cp-row">
                <summary>{row.question || "새 질문"}</summary>
                {input(
                  `faq.${i}.question`,
                  "질문",
                  row.question,
                  100,
                  set("question"),
                  "예약은 어떻게 하나요?",
                )}
                {input(
                  `faq.${i}.answer`,
                  "답변",
                  row.answer,
                  800,
                  set("answer"),
                  "문의 절차와 준비물을 알려주세요.",
                  5,
                )}
                {tools("faq", i)}
              </details>
            );
          })}
          {faq.length < 16 &&
            add(
              "질문 추가",
              (o) => ({ ...o, faq: [...(o.faq ?? []), { question: "", answer: "" }] }),
              `faq.${faq.length}.question`,
            )}
        </>
      )}
      {part === "career" && (
        <>
          {(!guided || c.sectionPhotos?.career) && illustration("career")}
          {career.map((row, i) => {
            const set = (key: "title" | "detail" | "period") => (v: string) =>
              change((o) => ({
                ...o,
                career: o.career?.map((item, k) => (i === k ? { ...item, [key]: v } : item)),
              }));
            return (
              <details className="cp-row" key={i}>
                <summary>
                  {row.period} {row.title || "새 " + careerCopy.item}
                </summary>
                {input(`career.${i}.title`, careerCopy.title, row.title, 100, set("title"))}
                {input(
                  `career.${i}.period`,
                  careerCopy.period,
                  row.period,
                  30,
                  set("period"),
                  careerCopy.hint,
                )}
                {input(`career.${i}.detail`, careerCopy.detail, row.detail, 300, set("detail"), "", 4)}
                {tools("career", i)}
              </details>
            );
          })}
          {guided && !c.sectionPhotos?.career && illustration("career")}
          {career.length < 10 &&
            add(
              careerCopy.item + " 추가",
              (o) => ({ ...o, career: [...(o.career ?? []), { period: "", title: "" }] }),
              `career.${career.length}.title`,
            )}
        </>
      )}
      {part === "services" && (
        <>
          {c.services.map((row, i) => {
            const set = (key: "title" | "description" | "meta") => (v: string) =>
              change((o) => ({
                ...o,
                services: o.services.map((item) => (item.id === row.id ? { ...item, [key]: v } : item)),
              }));
            return (
              <details className="cp-row" key={row.id}>
                <summary>
                  {guided && row.image && (
                    <img loading="lazy" alt="" src={mediaUrl(ownerId, row.image) + "?size=thumb"} />
                  )}
                  {row.title || "새 항목"}
                </summary>
                {input(`services.${i}.title`, "항목 이름", row.title, 30, set("title"))}
                {input(
                  `services.${i}.meta`,
                  business ? "가격 · 세부 정보" : "대상 · 시간 · 비용",
                  row.meta,
                  80,
                  set("meta"),
                  business ? "예를 들어 5,000원" : "입문자 · 90분 · 1:1",
                )}
                {input(
                  `services.${i}.description`,
                  "상세 설명",
                  row.description,
                  400,
                  set("description"),
                  "",
                  4,
                )}
                {photo(
                  ("service:" + row.id) as ImageTarget,
                  "항목 사진",
                  illustrationFor(c, row.image, i),
                  () =>
                    change((o) => ({
                      ...o,
                      services: o.services.map((item) =>
                        item.id === row.id ? { ...item, image: null } : item,
                      ),
                    })),
                  `services.${i}.image`,
                )}
                {tools("services", i)}
              </details>
            );
          })}
          {c.services.length < 6 &&
            add(
              "항목 추가",
              (o) => ({
                ...o,
                services: [...o.services, { id: crypto.randomUUID(), title: "", description: "" }],
              }),
              `services.${c.services.length}.title`,
            )}
        </>
      )}
      {part === "projects" && (
        <>
          {id === "projects" &&
            (c.experience === "chef" || c.experience === "florist") &&
            c.projects.length > 1 && (
              <label className="cp-check">
                <input
                  type="checkbox"
                  checked={c.featureGallery !== false}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    change((o) => ({ ...o, featureGallery: checked }));
                  }}
                />
                {c.experience === "chef"
                  ? "앞의 다섯 사진을 코스로 보여주기"
                  : "앞의 세 사진을 꽃 선물 선택지로 보여주기"}
              </label>
            )}
          <button className="cp-add" onClick={() => media.pick(null, "")}>
            <ImagePlus size={17} />
            {guided ? "사진 여러 장 추가" : "사진 추가"} · {photoCount(content)}/60
          </button>
          {c.projects.map((row, i) => {
            const set = (key: "title" | "description" | "meta" | "story") => (v: string) =>
              change((o) => ({
                ...o,
                projects: o.projects.map((item) => (item.id === row.id ? { ...item, [key]: v } : item)),
              }));
            const photoField = photo(
              ("project:" + row.id) as ImageTarget,
              business ? "사진" : "작업 사진",
              row.image,
              undefined,
              `projects.${i}.image`,
            );
            return (
              <details className="cp-row" key={row.id}>
                <summary>
                  {row.image && (
                    <img loading="lazy" src={mediaUrl(ownerId, row.image) + "?size=thumb"} alt="" />
                  )}
                  {row.title || (business ? "새 사진" : "새 작업")}
                </summary>
                {guided && photoField}
                {input(
                  `projects.${i}.title`,
                  business ? "사진 제목" : "작업 이름",
                  row.title,
                  50,
                  set("title"),
                )}
                {input(
                  `projects.${i}.meta`,
                  business ? "한 줄 정보" : "연도 · 역할",
                  row.meta,
                  80,
                  set("meta"),
                  business ? "예를 들어 계절 한정" : "2026 · 아트 디렉션",
                )}
                {input(
                  `projects.${i}.description`,
                  business ? "사진 설명" : "작업 설명",
                  row.description,
                  400,
                  set("description"),
                  "",
                  4,
                )}
                {!guided && photoField}
                {input(
                  `projects.${i}.story`,
                  "확대하면 보이는 이야기",
                  row.story,
                  900,
                  set("story"),
                  "작업 과정이나 사진 속 이야기를 적어 보세요.",
                  4,
                )}
                {row.image && (c.projects.length > 1 || row.beforeId) && (
                  <ComparisonPicker
                    ownerId={ownerId}
                    index={i}
                    rows={c.projects}
                    apply={(id) => {
                      change((o) => ({
                        ...o,
                        projects: o.projects.map((item) => {
                          if (item.id !== row.id) return item;
                          const copy = { ...item };
                          if (id) copy.beforeId = id;
                          else delete copy.beforeId;
                          return copy;
                        }),
                      }));
                    }}
                  />
                )}
                {tools("projects", i)}
              </details>
            );
          })}
        </>
      )}
      {part === "schedule" && (
        <>
          <ScheduleEditor
            entries={c.schedule ?? []}
            disabled={disabled}
            onChange={(schedule) => {
              change((o) => ({ ...o, schedule }));
              jump("schedule");
            }}
          />
          <p>신청 링크가 없는 모집 중 일정은 문의 양식이 켜져 있으면 일정 문의로 연결돼요.</p>
          {heading("scheduleTitle", "일정 제목", nav.names.schedule || "공개 일정")}
          {heading("scheduleIntro", "참여 방법 · 공지", "", 300, 4)}
          {illustration("schedule")}
        </>
      )}
      {part === "contact" && (
        <>
          <label className="cp-check">
            <input
              data-field="inquiryEnabled"
              type="checkbox"
              checked={c.inquiryEnabled !== false}
              onChange={() => change((o) => ({ ...o, inquiryEnabled: o.inquiryEnabled === false }))}
            />
            온라인 문의 받기
          </label>
          {field("phone", "전화번호", 24, "예시 · 010-0000-0000")}
          {field("email", "이메일", 254, "name@example.com")}
          {field("kakao", "카카오톡 링크", 2000, "https://")}
          {field("address", "주소", 200, "예시 · 서울시 ○○구 ○○로 12")}
          {c.links.length < 3 &&
            !c.links.some((link) => link.label === "지도 보기") &&
            add(
              "지도 링크 추가",
              (o) => ({
                ...o,
                links: [...o.links, { id: crypto.randomUUID(), url: "", label: "지도 보기" }],
              }),
              `links.${c.links.length}.url`,
            )}
          {field("hours", "운영 시간", 100, "예시 · 평일 오전 10시부터 오후 6시")}
          {field("businessInfo", "사업자 정보", 400, "상호 · 대표자 · 사업자등록번호 등 필요한 정보", 3)}
          {c.links.map((row, i) => (
            <details className="cp-row" key={row.id}>
              <summary>{row.label || "새 링크"}</summary>
              {input(`links.${i}.label`, "링크 이름", row.label, 40, (v) =>
                change((o) => ({
                  ...o,
                  links: o.links.map((item) => (item.id === row.id ? { ...item, label: v } : item)),
                })),
              )}
              {input(
                `links.${i}.url`,
                row.label === "지도 보기" ? "지도에서 복사한 공유 링크" : "링크 주소",
                row.url,
                2000,
                (v) =>
                  change((o) => ({
                    ...o,
                    links: o.links.map((item) => (item.id === row.id ? { ...item, url: v } : item)),
                  })),
                "https://",
              )}
              {tools("links", i)}
            </details>
          ))}
          {c.links.length < 3 &&
            add(
              "SNS · 외부 링크 추가",
              (o) => ({ ...o, links: [...o.links, { id: crypto.randomUUID(), url: "", label: "" }] }),
              `links.${c.links.length}.label`,
            )}
          <details className="cp-row">
            <summary>문의 문구 세부 설정</summary>
            {guided && titles}
            {heading("contactKicker", "작은 제목", "CONTACT", 30)}
            {heading("contactActionTitle", "연락 버튼 제목", "", 40)}
            {heading("contactActionText", "연락 버튼 설명", "", 100)}
            {heading("inquiryKicker", "양식 작은 제목", "INQUIRY", 30)}
            {heading("inquiryTitle", "양식 제목", "문의 남기기", 80)}
            {heading("inquiryIntro", "양식 안내", "내용을 확인한 뒤 남겨주신 연락처로 답변드릴게요.", 200, 3)}
          </details>
        </>
      )}
      {guided && titles && part !== "contact" && (
        <details className="cp-group">
          <summary>이 영역의 제목과 소개 문구</summary>
          {titles}
        </details>
      )}
    </fieldset>
  );
}
