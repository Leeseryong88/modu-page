"use client";
import type { SeatCounts } from "@/lib/booking-details";
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { CanvasLayer, type EditLayer } from "./canvas-layer";
import { Schedule } from "./schedule";
import { datesFor } from "@/lib/booking-plan";
import { dayInKorea, eventPurpose, scheduleLink } from "@/lib/schedule-dates";
import { ArrowUpRight, ArrowUp, ArrowRight, Menu, MessageCircle, Pencil, Phone, Plus, X } from "lucide-react";
import { ImagePlus } from "lucide-react";
import { BRAND, COLORS, SITE_ORIGIN, publicSiteUrl } from "@/lib/brand";
import { phoneHref } from "@/lib/utils";
import { isBlock, menuSections } from "@/lib/page-model";
import { type SiteContent, type SiteImage } from "@/lib/schema";
import { coverSource, mediaUrl, responsiveSource } from "@/lib/media";
import { DEFAULT_LAYOUT } from "@/lib/section-layouts";
import { businessCopy, contactCopy } from "@/lib/business-copy";
import { Highlights, Reviews, Questions } from "./site-extras";
import { artSource } from "@/lib/cover-art";
import { CoverActions, ProfileCover, hasProfileCover, initialsFor } from "./profile-cover";
import { useSiteNavigation } from "./site-navigation";
import {
  hasContent,
  illustrationFor,
  kindFor,
  labelFor,
  onlyVisible,
  sectionView,
  type SectionId,
  type PageSection,
  type SitePart,
} from "@/lib/page-model";
import { InquiryForm, type InquiryHandle } from "./inquiry-form";
import { experienceInfo, projectBefore } from "@/lib/experience";
import { galleryFocus, galleryWindow } from "@/lib/gallery-focus";
import { OfferLink, ProjectFocus } from "./project-focus";
import { IMAGE_DRAG_TYPE, imageStyle, type ImageTarget } from "@/lib/image-layout";

const SiteDialogs = lazy(() => import("./site-dialogs"));
export { mediaUrl } from "@/lib/media";

export type LiveEditing = {
  slide?: SitePart | "menu";
  layer?: EditLayer;
  inline?: { part: SitePart; path: string; editor: ReactNode };
  reviewIndex: number;
  setReviewIndex: (index: number) => void;
  gallery?: { index?: number; select: (index: number) => void };
  open: (section: SitePart, path?: string) => void;
  drop: (part: SitePart, target: ImageTarget, id: string) => void;
  menu?: (id: SectionId | "name") => void;
  menuNotice?: (count: number, characters: number) => ReactNode;
  highlightAction?: ReactNode;
  addDate?: (date: string, purpose: "booking" | "share") => void;
  separateTitle?: boolean;
  controls?: (part: SitePart) => ReactNode;
};

function SiteCredit() {
  return (
    <span className="fo-credit" lang="en">
      <svg aria-hidden="true" width="19" height="19" viewBox="0 0 64 64">
        <use href={BRAND.mark + "#mark"} />
      </svg>
      <span>Made with <b>{BRAND.logoText}</b></span>
    </span>
  );
}

export function BusinessTemplate({
  content,
  ownerId,
  slug,
  preview = false,
  exampleImages,
  current,
  onSection,
  editing,
  allPages,
  outline = false,
  previewPart,
  previewPath,
  previewSeats,
  previewSchedulePurpose,
}: {
  content: SiteContent;
  ownerId: string;
  slug?: string;
  preview?: boolean;
  exampleImages?: Record<string, string>;
  current?: SitePart;
  onSection?: (id: SitePart) => void;
  editing?: LiveEditing;
  allPages?: boolean;
  outline?: boolean;
  previewPart?: SitePart;
  previewPath?: string;
  previewSeats?: Readonly<SeatCounts>;
  previewSchedulePurpose?: "share" | "booking";
}) {
  const c = preview ? onlyVisible(content) : content;
  // Isolate the editor only. The map, full preview and visitor still use
  // this template and the full list of destinations for menus and links.
  const slide = editing?.slide ?? (previewPath === "logo" ? "menu" : previewPart);
  const previewRow = previewPath?.match(/^(projects|reviews|faq)\.(\d+)\./)?.[2];
  const previewIndex = previewRow === undefined ? undefined : Number(previewRow);
  const cover = editing?.inline?.part === "hero" ? editing.inline : undefined;
  const titlePath = editing?.separateTitle || c.heroTitle !== undefined ? "heroTitle" : "name";
  const layout = { ...DEFAULT_LAYOUT, ...c.layout };
  const PageTag = preview ? "div" : "main";
  const copy = businessCopy(c.industry);
  const contactText = contactCopy(c);
  const showDetails =
    !c.designVersion || !!(c.region || c.address || c.hours || c.email || c.businessInfo || c.links.length);
  const isExample = !!exampleImages;
  const signature = hasProfileCover({ ...c, layout });
  const brand = signature ? initialsFor(c.name, c.designVersion) : c.name || "Home";
  const imageSource = (image: SiteImage, thumb = false) =>
    exampleImages?.[image.id] || mediaUrl(ownerId, image, slug, thumb || outline ? "thumb" : undefined);
  const instance = useId();
  const anchor = (name: string) => (preview ? `preview-${instance.replace(/:/g, "")}-${name}` : name);
  const [menu, setMenu] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [gallery, setGallery] = useState<SectionId>("projects");
  const [destination, setDestination] = useState<string | null>(null);
  const [destinationFocus, setDestinationFocus] = useState<HTMLElement | null>(null);
  function showDestination(href: string) {
    setDestinationFocus(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setDestination(href);
  }
  const inquiryTarget = useRef<InquiryHandle>(null);
  const lastFocus = useRef<HTMLButtonElement | null>(null);
  const color = COLORS[c.color];
  const projects = sectionView(c, gallery).projects.filter((p) => p.image && p.title.trim());
  const { header, sections, navigate, visible, active, tabs } = useSiteNavigation(
    c,
    preview,
    anchor,
    current ?? previewPart,
    onSection,
    !!editing || !!previewPart || outline,
  );
  const [limits, setLimits] = useState<Record<string, number>>({});
  const menuIds = menuSections(
    c,
    sections.map((s) => s.id),
  );
  const menuItems = sections.filter(({ id }) => menuIds.includes(id));
  const menuCharacters = menuItems.reduce((n, item) => n + item.label.length, 0);
  const compact = menuItems.length > 8 || menuCharacters > 36;

  useEffect(() => {
    const bar = header.current;
    if (!menu || !bar) return;
    const first = bar.querySelector<HTMLAnchorElement>("nav a");
    first?.focus({ preventScroll: true });
    if (first?.parentElement) first.parentElement.scrollTop = 0;
    const closeOutside = (e: Event) => {
      if (e.target instanceof Node && !bar.contains(e.target)) setMenu(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [menu, header]);

  const contactId = c.inquiryEnabled !== false ? "inquiry" : "contact";
  const offer = experienceInfo(c);
  function offerAction(name: string) {
    if (!offer || !name.trim() || contactId !== "inquiry" || !sections.some(({ id }) => id === "contact"))
      return null;
    return (
      <OfferLink
        title={name}
        anchor={anchor("inquiry")}
        action={offer.action}
        onPick={(item) => {
          if (!editing) inquiryTarget.current?.selectItem(item);
        }}
      />
    );
  }
  const actionProps = {
    content: editing || previewPath ? content : c,
    markActions: !!previewPath,
    anchor,
    onExternal: preview || isExample ? showDestination : undefined,
    editAction: editing
      ? (i: number) => editing.open("hero", i < 0 ? "addAction" : `actions.${i}.label`)
      : undefined,
  };
  function contact(href: string, children: ReactNode, variant = "primary") {
    const cls = "business-button " + variant;
    return preview || isExample ? (
      <button className={cls} onClick={() => showDestination(href)}>
        {children}
      </button>
    ) : (
      <a className={cls} href={href}>
        {children}
      </a>
    );
  }
  function action(href: string, children: ReactNode, path?: string) {
    if (editing && path)
      return (
        <button className="fo-link" data-path={path} onClick={() => editing.open("contact", path)}>
          {children}
        </button>
      );
    return preview || isExample ? (
      <button className="fo-link" data-path={path} onClick={() => showDestination(href)}>
        {children}
      </button>
    ) : (
      <a
        href={href}
        className="fo-link"
        {...(!href.startsWith("tel:") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {children}
      </a>
    );
  }
  function moveImage(direction: number) {
    setLightbox((i) => (i === null ? null : (i + direction + projects.length) % projects.length));
  }
  function picture(
    image: SiteImage | null | undefined,
    target: ImageTarget,
    path: string,
    alt = "",
    small = false,
  ) {
    // A new slide can start from an empty photo slot. Do not insert large
    // placeholders into existing text-only compositions.
    if (
      editing?.slide && editing.slide !== "menu" && editing.slide !== "hero" && !image &&
      (isBlock(editing.slide) || !hasContent(c, editing.slide)) &&
      (target === "about" || target === "career" || target === "schedule" || target.startsWith("service:"))
    ) {
      return (
        <button type="button" className="slide-image-slot" data-picture={target} data-path={path}>
          <ImagePlus aria-hidden size={22} />사진 추가
        </button>
      );
    }
    return (
      image && (
        <div className="fo-photo" data-path={path} data-picture={target}>
          <img
            src={imageSource(image, small)}
            alt={alt}
            srcSet={exampleImages || outline ? undefined : responsiveSource(ownerId, image, slug)}
            sizes="auto, (max-width: 700px) 100vw, 45vw"
            style={imageStyle(image)}
            loading="lazy"
            width={image.width}
            height={image.height}
          />
        </div>
      )
    );
  }
  function sectionTitle(
    slot: LiveEditing["inline"],
    key: PageSection,
    small: string,
    text: string,
    intro?: string,
  ) {
    const kicker = !["career", "schedule", "reviews", "faq"].includes(key);
    const top = kicker && slot?.path === "headings." + key + "Kicker" ? slot.editor : small;
    const heading = slot?.path === "headings." + key + "Title" ? slot.editor : text;
    const lead = slot?.path === "headings." + key + "Intro" ? slot.editor : intro;
    return (
      <div className="fo-title">
        {top && (
          <p
            className="fo-eyebrow"
            data-path={
              "headings." +
              key +
              (["career", "schedule", "reviews", "faq"].includes(key) ? "Title" : "Kicker")
            }
          >
            {top}
          </p>
        )}
        {heading && <h2 data-path={"headings." + key + "Title"}>{heading}</h2>}
        {lead && (
          <p className="fo-lead" data-path={"headings." + key + "Intro"}>
            {lead}
          </p>
        )}
      </div>
    );
  }
  function linkTo(key: PageSection, title: string) {
    return (
      sections.some((item) => item.id === key) && (
        <a className="fo-next" href={"#" + anchor(key)}>
          {title}
          <ArrowRight size={18} />
        </a>
      )
    );
  }
  const numbers = (n: number) => String(n).padStart(2, "0");
  function sectionContent(part: SectionId, c: SiteContent) {
    const h = c.headings ?? {};
    const slot = editing?.inline?.part === part ? editing.inline : undefined;
    const at = (path: string) => (slot?.path === path ? slot.editor : undefined);
    const title = (key: PageSection, small: string, text: string, intro?: string) =>
      sectionTitle(slot, key, small, text, intro);
    const contents: Record<PageSection, () => ReactNode> = {
      about: () => (
        <div className="fo-story" data-layout={c.aboutLayout ?? "auto"}>
          {picture(illustrationFor(c, c.sectionPhotos?.about, 0), "about", "sectionPhotos.about")}
          <div>
            {title("about", h.aboutKicker ?? "ABOUT", h.aboutTitle ?? copy.about)}
            <p className="fo-bio" data-path="about">
              {at("about") ?? (c.about || (editing?.slide && <span className="slide-placeholder">눌러서 소개글을 입력하세요</span>))}
            </p>
            {(c.region || at("region")) && (
              <p className="fo-location">
                {(c.name || at("name")) && (
                  <>
                    <span data-path="name">{at("name") ?? c.name}</span>
                    {" / "}
                  </>
                )}
                <span data-path="region">{at("region") ?? c.region}</span>
              </p>
            )}
            {tabs && linkTo("career", c.navigation?.names.career || "경력과 활동")}
          </div>
        </div>
      ),
      career: () => (
        <div className="fo-career">
          <div>
            {title("career", "EXPERIENCE", h.careerTitle ?? "경력과 활동", h.careerIntro)}
            {picture(illustrationFor(c, c.sectionPhotos?.career, 1), "career", "sectionPhotos.career")}
          </div>
          <div className="fo-timeline">
            {c.career?.map((row, i) => (
              <article key={i} data-path={`career.${i}.title`}>
                {(row.period || at(`career.${i}.period`)) && (
                  <span data-path={`career.${i}.period`}>{at(`career.${i}.period`) ?? row.period}</span>
                )}
                <h3>{at(`career.${i}.title`) ?? (row.title || (editing && "새 경력"))}</h3>
                {(row.detail || at(`career.${i}.detail`)) && (
                  <p data-path={`career.${i}.detail`}>{at(`career.${i}.detail`) ?? row.detail}</p>
                )}
              </article>
            ))}
            {tabs && linkTo("projects", c.navigation?.names.projects || "작업 보기")}
          </div>
        </div>
      ),
      services: () => (
        <>
          {title(
            "services",
            h.servicesKicker ?? "SERVICES",
            h.servicesTitle ?? copy.servicesTitle,
            h.servicesIntro,
          )}
          <div className="fo-services" data-layout={c.serviceLayout ?? "auto"}>
            {c.services.map((s, i) => (
              <article key={s.id} data-path={"services." + i + ".title"}>
                {picture(
                  illustrationFor(c, s.image, i),
                  ("service:" + s.id) as ImageTarget,
                  `services.${i}.image`,
                  "",
                  true,
                )}
                <div>
                  <span className="fo-num">{numbers(i + 1)}</span>
                  <h3>{at(`services.${i}.title`) ?? (s.title || (editing && "새 항목"))}</h3>
                  {(s.meta || (editing && isBlock(part)) || at(`services.${i}.meta`)) && (
                    <strong data-path={`services.${i}.meta`}>{at(`services.${i}.meta`) ?? (s.meta || (editing?.slide && <span className="slide-placeholder">가격 · 정보 입력</span>))}</strong>
                  )}
                  {(s.description || (editing && isBlock(part)) || at(`services.${i}.description`)) && (
                    <p data-path={`services.${i}.description`}>
                      {at(`services.${i}.description`) ?? (s.description || (editing?.slide && <span className="slide-placeholder">설명 입력</span>))}
                    </p>
                  )}
                  {offerAction(s.title)}
                </div>
              </article>
            ))}
          </div>
          <div className="fo-actions">
            {linkTo("schedule", "일정 확인하기")}
            {linkTo("contact", c.navigation?.names.contact || "문의하기")}
          </div>
        </>
      ),
      projects: () => {
        const rows = editing || previewPath ? c.projects : c.projects.filter((p) => p.image && p.title.trim());
        const { count: featureCount, style } = galleryFocus(c, part, rows.length);
        const photoCount = galleryWindow(rows.length, featureCount, limits[part]);
        const displayed = editing || previewPath ? rows : rows.slice(0, photoCount);
        const frame = (p: SiteContent["projects"][number], i: number) => (
          <button
            key={p.id}
            className="fo-frame"
            data-path={`projects.${i}.image`}
            data-picture={"project:" + p.id}
            aria-label={
              p.title + (editing ? " 편집" : projectBefore(rows, p) ? " 전후 비교 보기" : " 사진 확대 보기")
            }
            onClick={(event) => {
              if (editing) return editing.open(part, `projects.${i}.image`);
              lastFocus.current = event.currentTarget;
              setGallery(part);
              setLightbox(i);
            }}
          >
            {p.image && (
              <img
                style={imageStyle(p.image)}
                src={imageSource(p.image, c.gallery !== "feature" && (c.gallery !== "classic" || i > 0))}
                srcSet={exampleImages || outline ? undefined : responsiveSource(ownerId, p.image, slug)}
                sizes="auto, (max-width: 700px) 100vw, 50vw"
                width={p.image.width}
                height={p.image.height}
                alt={p.title}
                loading="lazy"
              />
            )}
            {!editing && projectBefore(rows, p) && <strong className="fo-pair-label">전후 비교</strong>}
            <span>{editing ? <Pencil size={17} /> : <ArrowUpRight size={22} />}</span>
          </button>
        );
        const featured = displayed.slice(0, featureCount);
        const rest = displayed.slice(featureCount);
        return (
          <>
            {title(
              "projects",
              h.projectsKicker ?? "SELECTED WORK",
              h.projectsTitle ?? copy.projects,
              h.projectsIntro,
            )}
            {!!featureCount && (
              <ProjectFocus
                rows={featured}
                flowers={style === "petals"}
                action={offerAction}
                at={at}
                editing={editing?.gallery}
                previewIndex={previewIndex}
              >
                {featured.map(frame)}
              </ProjectFocus>
            )}
            <div
              className={"fo-works fo-" + (c.gallery ?? "classic")}
              hidden={!!featureCount && !rest.length}
            >
              {rest.map((p, j) => {
                const i = j + featureCount;
                return (
                  <article
                    key={p.id}
                    data-path={`projects.${i}.title`}
                    style={{ "--ratio": p.image ? p.image.width / p.image.height : 1 } as CSSProperties}
                  >
                    {frame(p, i)}
                    <div className="fo-caption">
                      <h3>{at(`projects.${i}.title`) ?? (p.title || (editing && "작업 제목"))}</h3>
                      {(p.meta || at(`projects.${i}.meta`)) && (
                        <small data-path={`projects.${i}.meta`}>{at(`projects.${i}.meta`) ?? p.meta}</small>
                      )}
                    </div>
                    {(p.description || at(`projects.${i}.description`)) && (
                      <p data-path={`projects.${i}.description`}>
                        {at(`projects.${i}.description`) ?? p.description}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
            {!editing && !previewPath && rows.length > photoCount && (
              <button
                className="gallery-more"
                onClick={() => setLimits((old) => ({ ...old, [part]: (old[part] ?? 0) + 12 }))}
              >
                사진 더 보기 ({photoCount}/{rows.length})
              </button>
            )}
            {tabs && linkTo("contact", c.navigation?.names.contact || "협업 문의")}
          </>
        );
      },
      schedule: () => {
        const entries = previewSchedulePurpose
          ? c.schedule?.filter((event) => eventPurpose(event) === previewSchedulePurpose)
          : c.schedule;
        const selected = previewPath?.startsWith("schedule.")
          ? entries?.find((event) => event.id === previewPath.split(".")[1])
          : undefined;
        const dates = selected?.bookingPlan ? datesFor(selected) : [];
        const previewDate = dates.find((d) => d >= dayInKorea()) ?? dates.at(-1) ?? selected?.date;
        return (
          <>
            <div className="fo-program">
              {title(
                "schedule",
                "SCHEDULE",
                h.scheduleTitle ?? (c.navigation?.names.schedule || "공개 일정"),
                h.scheduleIntro,
              )}
              {picture(illustrationFor(c, c.sectionPhotos?.schedule, 2), "schedule", "sectionPhotos.schedule")}
            </div>
            <Schedule
              onInquiry={(name) => inquiryTarget.current?.selectEvent(name)}
              entries={entries ?? []}
              siteName={c.name}
              bookingSlug={preview || isExample || editing ? undefined : slug}
              previewSeats={previewSeats}
              startWithCalendar={c.scheduleView === "calendar"}
              shareUrl={preview && slug ? scheduleLink(publicSiteUrl(slug), c.schedule, previewSchedulePurpose) : undefined}
              preferredPurpose={selected ? eventPurpose(selected) : previewSchedulePurpose ?? c.schedulePurpose}
              previewDate={previewDate}
              addDate={editing?.addDate}
              anchor={anchor("schedule")}
              inquiry={c.inquiryEnabled !== false ? anchor("inquiry") : undefined}
              preview={preview || isExample}
              edit={editing ? () => editing.open("schedule") : undefined}
            />
          </>
        );
      },
      reviews: () => (
        <>
          {title("reviews", "REVIEWS", h.reviewsTitle ?? "함께한 분들의 이야기", h.reviewsIntro)}
          <Reviews
            rows={c.reviews ?? []}
            spotlight={c.reviewLayout === "spotlight"}
            previewIndex={previewIndex}
            editing={
              editing &&
              (current === part ? { ...editing, open: (_, path) => editing.open(part, path) } : undefined)
            }
          />
          {tabs &&
            (linkTo("faq", c.navigation?.names.faq || "자주 묻는 질문") ||
              linkTo("contact", c.navigation?.names.contact || "문의하기"))}
        </>
      ),
      faq: () => (
        <>
          {title("faq", "FAQ", h.faqTitle ?? "자주 묻는 질문", h.faqIntro)}
          <Questions rows={c.faq ?? []} inline={slot} editing={!!editing?.slide} previewIndex={previewIndex}/>
          {linkTo("contact", c.navigation?.names.contact || "문의하기")}
        </>
      ),
      contact: () => (
        <>
          <div className="fo-reach">
            <div>
              {title(
                "contact",
                h.contactKicker ?? "CONTACT",
                h.contactTitle ?? contactText.contactTitle,
                h.contactIntro ?? contactText.contactIntro,
              )}
              {(c.phone || c.kakao) && (
                <div className="fo-contact-buttons">
                  {(h.contactActionTitle || at("headings.contactActionTitle")) && (
                    <h3 data-path="headings.contactActionTitle">{at("headings.contactActionTitle") ?? h.contactActionTitle}</h3>
                  )}
                  {(h.contactActionText || at("headings.contactActionText")) && <p data-path="headings.contactActionText">{at("headings.contactActionText") ?? h.contactActionText}</p>}
                  {c.phone &&
                    action(
                      phoneHref(c.phone),
                      <>
                        <Phone size={17} />
                        {c.phone}
                      </>,
                      "phone",
                    )}
                  {c.kakao &&
                    action(
                      c.kakao,
                      <>
                        <MessageCircle size={17} />
                        카카오톡 상담
                      </>,
                      "kakao",
                    )}
                </div>
              )}
            </div>
            {(showDetails || at("region") || at("address") || at("hours")) && (
              <div className="fo-details">
                <strong data-path="name">{at("name") ?? c.name}</strong>
                {(c.region || at("region")) && <p data-path="region">{at("region") ?? c.region}</p>}
                {(c.address || at("address")) && <p data-path="address">{at("address") ?? c.address}</p>}
                {(c.hours || at("hours")) && <p data-path="hours">{at("hours") ?? c.hours}</p>}
                {c.email && <div>{action("mailto:" + c.email, c.email, "email")}</div>}
                {(c.businessInfo || at("businessInfo")) && (
                  <p data-path="businessInfo">{at("businessInfo") ?? c.businessInfo}</p>
                )}
                {c.links.map(
                  (l, i) =>
                    l.label &&
                    l.url && (
                      <div key={l.id}>
                        {action(
                          l.url,
                          <>
                            {l.label}
                            <ArrowUpRight size={16} />
                          </>,
                          `links.${i}.label`,
                        )}
                      </div>
                    ),
                )}
              </div>
            )}
          </div>
          {c.inquiryEnabled !== false && (
            <InquiryForm
              key={c.experience ?? "standard"}
              eventTarget={inquiryTarget}
              onConfigure={editing ? () => editing.open("contact", "inquiryEnabled") : undefined}
              experience={c.experience}
              siteName={c.name}
              slug={slug}
              mode={isExample ? "example" : preview ? "preview" : "public"}
              anchorId={anchor("inquiry")}
              intro={{
                kicker: at("headings.inquiryKicker") ?? h.inquiryKicker ?? "INQUIRY",
                title: at("headings.inquiryTitle") ?? h.inquiryTitle ?? "문의 남기기",
                text: at("headings.inquiryIntro") ?? h.inquiryIntro ?? "내용을 확인한 뒤 남겨주신 연락처로 답변드릴게요.",
              }}
            />
          )}
        </>
      ),
    };
    return contents[kindFor(c, part) as PageSection]();
  }

  function block(part: SitePart, children: ReactNode) {
    const activePart = editing && (current ?? "hero") === part;
    const heading = labelFor(c, part);
    const empty = part !== "hero" && editing?.inline?.part !== part && !hasContent(c, part);
    return (
      <section
        key={part}
        data-part={part}
        data-surface={c.surfaces?.[part]}
        aria-label={heading}
        id={anchor(part === "hero" ? "business-top" : part)}
        tabIndex={-1}
        className={"fo-block fo-section-" + kindFor(c, part) + (activePart ? " fo-selected" : "")}
        onClick={(event) => {
          const el = event.target as Element;
          if (!editing || el.closest("a,button,form,input,textarea,select,label")) return;
          const path = el.closest<HTMLElement>("[data-path]")?.dataset.path;
          editing.open(part, path ?? (part !== "hero" && el === event.currentTarget ? "layout" : undefined));
        }}
      >
        {editing && !c.hero && part === "hero" && (
          <button className="fo-add-hero" onClick={() => editing.open("hero", "addHero")}>
            <Plus size={17} />
            대표 사진 추가
          </button>
        )}
        {editing && !editing.controls && (
          <button className="fo-edit" onClick={() => editing.open(part)}>
            <Pencil size={13} />
            {heading} 편집
          </button>
        )}
        {empty && outline ? <div className="slide-empty-map">{heading}</div> : empty && editing && !slide ? (
          <button className="fo-empty" onClick={() => editing.open(part)}>
            <Plus size={28} />
            <b>{heading} 추가</b>내용을 채우면 사이트에 표시됩니다.
          </button>
        ) : (
          children
        )}
        {c.objects?.length ? <CanvasLayer objects={c.objects} part={part} source={imageSource} edit={editing?.layer}/> : null}
      </section>
    );
  }
  return (
    <>
      <div
        data-slide-view={slide}
        data-edition={c.designVersion}
        data-align={c.heroAlign}
        data-dim={c.heroShade !== undefined ? "" : undefined}
        data-experience={c.experience}
        data-motion={c.subtleMotion && !editing ? "soft" : undefined}
        data-spacing={c.finish?.spacing}
        data-shade={c.finish?.shade || undefined}
        data-balance={c.finish?.longTitle || undefined}
        onClick={navigate}
        className={`business-site folio theme-${layout.theme ?? layout.top} ${preview ? "is-preview" : ""} ${isExample ? "is-example" : ""} ${editing ? "fo-editing" : ""}`}
        style={
          {
            "--accent": color.value,
            "--accent-soft": color.soft,
            "--hero-align": c.heroAlign,
            "--hero-light": c.heroShade !== undefined ? 1 - c.heroShade / 100 : undefined,
          } as CSSProperties
        }
        onDragOver={(e) => {
          if (editing && e.dataTransfer.types.includes(IMAGE_DRAG_TYPE)) e.preventDefault();
        }}
        onDrop={(e) => {
          if (!editing) return;
          e.preventDefault();
          const id = e.dataTransfer.getData(IMAGE_DRAG_TYPE);
          const target = (e.target as Element).closest<HTMLElement>("[data-picture]")?.dataset.picture;
          const part = (e.target as Element).closest<HTMLElement>("[data-part]")?.dataset.part ?? "hero";
          if (target && id) editing.drop(part as SitePart, target as ImageTarget, id);
        }}
      >
        <PageTag
          className="fo-page"
          data-type={c.typography}
          data-tabs={tabs}
          onKeyDown={(e) => {
            if (e.key === "Escape" && menu) {
              setMenu(false);
              header.current?.querySelector<HTMLButtonElement>(".fo-toggle")?.focus({ preventScroll: true });
            }
          }}
        >
          {slide && slide !== "menu" && editing?.controls?.(slide)}
          {(!slide || slide === "menu") && <header className="fo-header" ref={header} data-compact={compact}>
            <a
              className="fo-brand"
              data-long-name={!c.logo && brand.length > 8 ? true : undefined}
              data-picture="logo"
              data-path="logo"
              aria-label={(c.name || "사이트") + " 홈"}
              href={"#" + anchor("business-top")}
              onClick={(e) => {
                setMenu(false);
                if (editing) {
                  e.preventDefault();
                  if (editing.menu && !c.logo) editing.menu("name");
                  else editing.open("hero", "logo");
                }
              }}
            >
              {c.logo ? (
                <img src={imageSource(c.logo, true)} style={imageStyle(c.logo)} alt={c.name} />
              ) : (
                brand
              )}
            </a>
            <nav
              aria-label={tabs ? "사이트 탭" : "홈페이지 메뉴"}
              id={anchor("menu")}
              className={menu ? "fo-open" : ""}
            >
              {menuItems.map(({ id, label }) => (
                <a
                  key={id}
                  data-menu={id}
                  href={"#" + anchor(id)}
                  onClick={(event) => {
                    setMenu(false);
                    if (editing?.menu) {
                      event.preventDefault();
                      editing.menu(id);
                    }
                  }}
                  aria-current={active === id ? (tabs ? "page" : "location") : undefined}
                >
                  {label}
                </a>
              ))}
            </nav>
            {menuItems.length > 0 && (
              <button
                className="fo-toggle"
                aria-controls={anchor("menu")}
                aria-label={menu ? "메뉴 닫기" : "메뉴 열기"}
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
              >
                {menu ? <X /> : <Menu />}
              </button>
            )}
          </header>}
          {(!slide || slide === "hero") && block(
            "hero",
            <>
              {signature ? (
                <ProfileCover
                  {...actionProps}
                  src={c.hero ? imageSource(c.hero) : undefined}
                  srcSet={exampleImages || outline ? undefined : coverSource(ownerId, c, slug)}
                  priority
                  editing={!!editing}
                  titlePath={titlePath}
                  inline={cover}
                />
              ) : (
                <div className={"region-top layout-" + layout.top}>
                  <section className="business-hero business-shell">
                    <div className="business-hero-copy">
                      <p data-path="specialty" className="business-label">
                        {cover?.path === "specialty"
                          ? cover.editor
                          : [
                              c.specialty || ((c.industry !== "기타" || !c.designVersion) && c.industry),
                              c.region,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                      </p>
                      <h1 data-path={titlePath}>
                        {cover?.path === titlePath ? cover.editor : c.heroTitle || c.name || "나의 이름"}
                      </h1>
                      {(c.subtitle || cover?.path === "subtitle") && (
                        <p data-path="subtitle">{cover?.path === "subtitle" ? cover.editor : c.subtitle}</p>
                      )}
                      <p className="business-tagline" data-path="tagline">
                        {cover?.path === "tagline"
                          ? cover.editor
                          : c.tagline || "한 줄로 나를 소개해 보세요."}
                      </p>
                      {actionProps.content.actions?.length ? (
                        <CoverActions {...actionProps} />
                      ) : (
                        sections.some((item) => item.id === "contact") && (
                          <div className="contact-buttons">
                            <a className="business-button primary" href={"#" + anchor(contactId)}>
                              문의하기
                            </a>
                            {c.phone &&
                              action(
                                phoneHref(c.phone),
                                <>
                                  <Phone size={18} />
                                  전화 문의
                                </>,
                              )}
                            {c.kakao && action(c.kakao, "카카오톡 상담")}
                          </div>
                        )
                      )}
                    </div>
                    <div
                      className="business-hero-image"
                      data-path="hero"
                      data-picture="hero"
                      data-art={!c.hero && c.textCover ? c.coverArt : undefined}
                    >
                      {!c.hero && c.textCover && c.coverArt && (
                        <img alt="" src={artSource(c.coverArt)} width={1200} height={900} />
                      )}
                      {c.hero && (
                        <img
                          src={imageSource(c.hero)}
                          srcSet={exampleImages || outline ? undefined : coverSource(ownerId, c, slug)}
                          sizes="100vw"
                          fetchPriority="high"
                          width={c.hero.width}
                          height={c.hero.height}
                          alt={c.name}
                          style={imageStyle(c.hero, c.heroPosition)}
                        />
                      )}
                    </div>
                  </section>
                </div>
              )}
              {editing?.slide === "hero" ? (
                <div className="slide-highlights">
                  <Highlights rows={c.highlights ?? []} inline={cover} />
                  {editing.highlightAction}
                </div>
              ) : <Highlights rows={c.highlights ?? []} inline={cover} />}
            </>,
          )}
          {sections.map(({ id }) => {
            if (slide ? id !== slide : !allPages && !visible(id) && id !== "contact") return null;
            const node = block(id, sectionContent(id, sectionView(c, id)));
            return id === "contact" ? (
              <div key={id} hidden={!slide && !allPages && !visible(id)}>
                {node}
              </div>
            ) : (
              node
            );
          })}
          {!slide && <footer className="fo-footer">
            <strong>{c.name}</strong>
            {preview ? (
              <button onClick={() => showDestination("/")}><SiteCredit /></button>
            ) : (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "4px 16px",
                  minWidth: 0,
                }}
              >
                <a href={SITE_ORIGIN}><SiteCredit /></a>
                {slug && (
                  <a
                    href={SITE_ORIGIN + "/service/report?site=" + encodeURIComponent(slug)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", minHeight: 36 }}
                  >
                    신고하기
                  </a>
                )}
              </div>
            )}
            <a href={"#" + anchor("business-top")} aria-label="맨 위로">
              <ArrowUp size={18} />
            </a>
          </footer>}
        </PageTag>
        {preview && !editing && c.phone && (
          <div className="business-mobile-contact" aria-hidden={lightbox !== null ? true : undefined}>
            {contact(
              phoneHref(c.phone),
              <>
                <Phone size={18} />
                전화 문의
              </>,
            )}
            {c.kakao &&
              contact(
                c.kakao,
                <>
                  <MessageCircle size={18} />
                  카카오톡 상담
                </>,
                "secondary",
              )}
          </div>
        )}
        {(lightbox !== null || destination !== null) && (
          <Suspense fallback={null}>
            <SiteDialogs
              lightbox={lightbox}
              setLightbox={setLightbox}
              lastFocus={lastFocus}
              moveImage={moveImage}
              projects={projects}
              showDetails={!!offer}
              imageSource={imageSource}
              offerAction={offerAction}
              destination={destination}
              setDestination={setDestination}
              destinationFocus={destinationFocus}
              isExample={isExample}
            />
          </Suspense>
        )}
      </div>
      {slide === "menu" && compact && editing?.menuNotice?.(menuItems.length, menuCharacters)}
      {!preview && c.phone && (
        <div
          className="business-mobile-contact public-mobile-contact"
          style={
            {
              "--accent": color.value,
              "--accent-soft": color.soft,
              "--hero-align": c.heroAlign,
              "--hero-light": c.heroShade !== undefined ? 1 - c.heroShade / 100 : undefined,
            } as CSSProperties
          }
          aria-hidden={lightbox !== null ? true : undefined}
        >
          {contact(
            phoneHref(c.phone),
            <>
              <Phone size={18} />
              전화 문의
            </>,
          )}
          {c.kakao &&
            contact(
              c.kakao,
              <>
                <MessageCircle size={18} />
                카카오톡 상담
              </>,
              "secondary",
            )}
        </div>
      )}
    </>
  );
}
