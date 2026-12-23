"use client";
import { Fragment, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ExternalLink, ImageIcon, Menu, MessageCircle, Phone, Plus, Trash2, X } from "lucide-react";
import { BRAND, COLORS } from "@/lib/brand";
import { phoneHref } from "@/lib/utils";
import { INDUSTRIES, type HeadingKey, type SiteContent, type SiteImage } from "@/lib/schema";
import { mediaUrl } from "@/lib/media";
import { DEFAULT_LAYOUT, SECTION_INFO, SECTION_TEMPLATES, type SiteSection } from "@/lib/section-layouts";
import { businessCopy } from "@/lib/business-copy";
import { ProfileCover, hasProfileCover } from "./profile-cover";
import { useSiteNavigation } from "./site-navigation";
import { Schedule } from "./schedule";
import { MAX_PHOTOS, type PageSection } from "@/lib/site-structure";
import "./structure.css";
import { InquiryForm, type InquiryHandle } from "./inquiry-form";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./business-template.css";
import "./photo-editing.css";
import "./text-editing.css";
import { imageStyle } from "@/lib/image-layout";
import { EditablePhoto, type PhotoEditing } from "./editable-photo";
export { mediaUrl } from "@/lib/media";
const INQUIRY_TITLE = "함께 나누고 싶은 이야기,\n여기에 남겨주세요.";

export type TextEditing = {
  disabled: boolean;
  issues: { path: string; message: string }[];
  onChange: (path: string, update: (content: SiteContent) => SiteContent) => void;
};

export function BusinessTemplate({ content: c, ownerId, slug, preview = false, exampleImages, photoEditing, textEditing, current, onSection, manageEvents }: {
  current?:PageSection; onSection?:(id:PageSection)=>void; manageEvents?:()=>void;
  content: SiteContent; ownerId: string; slug?: string; preview?: boolean; exampleImages?: Record<string, string>; photoEditing?: PhotoEditing; textEditing?: TextEditing;
}) {
  const layout = { ...DEFAULT_LAYOUT, ...c.layout };
  const PageTag = preview ? "div" : "main";
  const copy = businessCopy(c.industry);
  const isExample = !!exampleImages;
  const signature = hasProfileCover({ ...c, layout });
  const editing = !!(photoEditing || textEditing);
  const imageSource = (image: SiteImage) => exampleImages?.[image.id] || mediaUrl(ownerId, image);
  const projectSource = (image: SiteImage) => imageSource(image) + (exampleImages || c.gallery === "feature" ? "" : "?size=thumb");
  const instance = useId();
  const anchor = (name: string) => preview ? `preview-${instance.replace(/:/g, "")}-${name}` : name;
  const [menu, setMenu] = useState(false); const [lightbox, setLightbox] = useState<number | null>(null); const [destination, setDestination] = useState<string | null>(null);
  const [destinationFocus, setDestinationFocus] = useState<HTMLElement | null>(null);
  function showDestination(href: string) { setDestinationFocus(document.activeElement instanceof HTMLElement ? document.activeElement : null); setDestination(href); }
  const inquiryTarget = useRef<InquiryHandle>(null);
  const projectButtons = useRef<(HTMLButtonElement | null)[]>([]); const lastFocus = useRef(0);
  const color = COLORS[c.color];
  const services = c.services.filter(s => s.title.trim());
  const projects = editing ? c.projects : c.projects.filter(p => p.image && p.title.trim());
  const serviceItems = textEditing ? c.services : services;
  const { sections, navigation, navigate, visible, active, tabs } = useSiteNavigation(c,editing,preview,anchor,current,onSection);
  const [photoCount,setPhotoCount] = useState(12);
  const displayed = editing ? projects : projects.slice(0,photoCount);
  const selected = lightbox === null ? null : projects[lightbox];
  function contact(href: string, children: React.ReactNode, variant = "primary") {
    return preview || isExample ? <button className={`business-button ${variant}`} onClick={() => showDestination(href)}>{children}</button> : <a className={`business-button ${variant}`} href={href} {...(!href.startsWith("tel:") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{children}</a>;
  }
  function moveImage(direction: number) { setLightbox(i => i === null ? null : (i + direction + projects.length) % projects.length); }
  function issueFor(path: string) { return textEditing?.issues.find(issue => issue.path === path)?.message; }
  function setText<K extends "name" | "region" | "tagline" | "about" | "phone" | "kakao" | "address" | "hours">(key: K, value: SiteContent[K]) {
    textEditing?.onChange(key, content => ({ ...content, [key]: value }));
  }
  function moveList(key: "services" | "projects", index: number, direction: number) {
    textEditing?.onChange(key, content => {
      const next = [...content[key]];
      const target = index + direction;
      if (target < 0 || target >= next.length) return content;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return { ...content, [key]: next };
    });
  }
  const disabled = !!textEditing?.disabled;
  // An untouched heading follows the industry copy; an emptied one is hidden on the public page.
  function heading(key: HeadingKey, fallback: string, label: string, max: number, multiline = false): ReactNode {
    const value = c.headings?.[key] ?? fallback;
    if (!textEditing) return value || null;
    return <InlineField path={`headings.${key}`} label={label} value={value} max={max} multiline={multiline} placeholder={fallback} disabled={disabled} error={issueFor(`headings.${key}`)} onValue={next => textEditing.onChange(`headings.${key}`, content => ({ ...content, headings: { ...content.headings, [key]: next } }))} />;
  }
  const wrap = (Tag: "p" | "h2" | "h3", className: string | undefined, node: ReactNode) => node ? <Tag className={className}>{node}</Tag> : null;
  const nameInput = (suffix: string, showError = true) => textEditing && <InlineField path="name" idSuffix={suffix} showError={showError} className={suffix === "-brand" ? "business-brand inline-brand" : ""} label="이름 또는 페이지 이름" value={c.name} max={30} placeholder="이름을 입력해주세요" disabled={disabled} error={issueFor("name")} onValue={value => setText("name", value)} />;
  const logoImage = photoEditing
    ? <EditablePhoto target="logo" image={c.logo} src={c.logo ? imageSource(c.logo) : undefined} label="로고" className="editable-logo" editing={photoEditing} editPath="logo" />
    : c.logo && (c.logo.crop ? <span className="cropped-logo"><img src={imageSource(c.logo)} alt={`${c.name || "페이지"} 로고`} width={110} height={44} style={imageStyle(c.logo)} /></span> : <img src={imageSource(c.logo)} alt={`${c.name || "페이지"} 로고`} width={110} height={44} />);
  const career = c.career ?? [];
  const middleSections = {
    schedule: <Schedule onInquiry={name=>inquiryTarget.current?.selectEvent(name)} entries={c.schedule ?? []} title={c.navigation?.names.schedule || "공개 일정"} anchor={anchor("schedule")} inquiry={c.inquiryEnabled !== false ? anchor("inquiry") : undefined} preview={preview || isExample} edit={editing ? manageEvents : undefined}/>,
    career: (textEditing || career.length > 0) && <section id={anchor("career")} className="business-section business-shell">
      <p className="section-kicker">CAREER</p><h2>경력과 활동</h2>
      {career.length > 0 && <div className="career-list">{career.map((row, i) => {
        const edit = (key: "period" | "title", value: string) => textEditing?.onChange(`career.${i}.${key}`, content => ({
          ...content, career: content.career?.map((item,index) => index === i ? { ...item, [key]: value } : item),
        }));
        return <article key={i}>{textEditing ? <>
          <InlineField path={`career.${i}.period`} label={`${i+1}번째 기간`} value={row.period} max={30} disabled={disabled} placeholder="2024 — 현재" onValue={v => edit("period",v)} />
          <InlineField path={`career.${i}.title`} label={`${i+1}번째 경력`} value={row.title} max={100} disabled={disabled} error={issueFor(`career.${i}.title`)} placeholder="경력, 자격, 수상 또는 주요 활동" onValue={v => edit("title",v)} />
          <ItemTools label="경력" index={i} total={career.length} disabled={disabled}
            onMove={direction => textEditing.onChange("career", content => {
              const rows = [...(content.career ?? [])];
              rows.splice(i + direction,0,...rows.splice(i,1));
              return { ...content, career: rows };
            })}
            onDelete={() => textEditing.onChange("career", content => ({...content, career: content.career?.filter((_,index) => index !== i)}))} />
        </> : <><span>{row.period}</span><strong>{row.title}</strong></>}</article>;
      })}</div>}
      {textEditing && career.length < 10 && <button type="button" className="inline-add" disabled={disabled} onClick={() => textEditing.onChange("career", content => ({ ...content, career: [...(content.career ?? []),{period:"",title:""}] }))}><Plus size={17}/>경력 추가 ({career.length}/10)</button>}
    </section>,
    about: ((textEditing || c.about) && <section id={anchor("about")} className="business-section business-shell business-about">{wrap("p", "section-kicker", heading("aboutKicker", "ABOUT", "소개 영역 작은 제목", 30))}{wrap("h2", undefined, heading("aboutTitle", copy.about, "소개 영역 제목", 60))}{textEditing ? <InlineField path="about" label="상세 소개" value={c.about} max={1000} multiline placeholder="나의 경험과 관심사, 함께하고 싶은 일을 소개해주세요." disabled={disabled} error={issueFor("about")} onValue={value => setText("about", value)} /> : <p className="preserve-lines">{c.about}</p>}</section>),
    services: ((textEditing || !!services.length) && <section id={anchor("services")} className="business-section business-shell">{wrap("p", "section-kicker", heading("servicesKicker", "WHAT WE DO", "서비스 영역 작은 제목", 30))}{wrap("h2", undefined, heading("servicesTitle", copy.servicesTitle, "서비스 영역 제목", 60))}<div className="business-services">{serviceItems.map((s, i) => <article key={s.id}><span className="service-number">{String(i + 1).padStart(2, "0")}</span>{textEditing ? <><h3><InlineField path={`services.${i}.title`} label={`${i + 1}번째 항목 이름`} value={s.title} max={30} placeholder="예: 브랜드 디자인" disabled={disabled} error={issueFor(`services.${i}.title`)} onValue={value => textEditing.onChange(`services.${i}.title`, content => ({ ...content, services: content.services.map((item, index) => index === i ? { ...item, title: value } : item) }))} /></h3><p><InlineField path={`services.${i}.description`} label={`${i + 1}번째 항목 설명`} value={s.description} max={160} multiline placeholder="특징을 간단하게 알려주세요." disabled={disabled} error={issueFor(`services.${i}.description`)} onValue={value => textEditing.onChange(`services.${i}.description`, content => ({ ...content, services: content.services.map((item, index) => index === i ? { ...item, description: value } : item) }))} /></p><ItemTools label="서비스" index={i} total={c.services.length} disabled={disabled} onMove={direction => moveList("services", i, direction)} onDelete={() => { if (window.confirm(`${i + 1}번째 서비스를 초안에서 삭제할까요?`)) textEditing.onChange("services", content => ({ ...content, services: content.services.filter((_, index) => index !== i) })); }} /></> : <><h3>{s.title}</h3>{s.description && <p>{s.description}</p>}</>}</article>)}</div>{textEditing && c.services.length < 6 && <button type="button" className="inline-add" disabled={disabled} onClick={() => textEditing.onChange("services", content => content.services.length >= 6 ? content : { ...content, services: [...content.services, { id: crypto.randomUUID(), title: "", description: "" }] })}><Plus size={17} />항목 추가 ({c.services.length}/6)</button>}</section>),
    projects: ((!!projects.length || editing) && <section id={anchor("projects")} className="business-section business-shell">{wrap("p", "section-kicker", heading("projectsKicker", "OUR WORK", "사진 영역 작은 제목", 30))}{wrap("h2", undefined, heading("projectsTitle", copy.projects, "사진 영역 제목", 60))}<div className={`business-projects gallery-${c.gallery ?? "classic"}`}>{displayed.map((p, i) => <article key={p.id} style={p.image ? { "--frame": p.image.width / p.image.height } as CSSProperties : undefined}>{photoEditing ? <EditablePhoto target={`project:${p.id}`} image={p.image} src={p.image ? projectSource(p.image) : undefined} label={`${i + 1}번째 소개 사진`} className="project-photo" editing={photoEditing} editPath={`projects.${i}.image`} /> : p.image && <button className="project-photo" ref={el => { projectButtons.current[i] = el; }} aria-label={`${p.title} 사진 확대 보기`} onClick={() => { lastFocus.current = i; setLightbox(i); }}><img style={imageStyle(p.image!)} src={projectSource(p.image)} width={p.image.width} height={p.image.height} alt={p.title} loading="lazy" /><span>사진 크게 보기</span></button>}{textEditing ? <><h3><InlineField path={`projects.${i}.title`} label={`${i + 1}번째 사진 제목`} value={p.title} max={50} placeholder="사진 제목" disabled={disabled} error={issueFor(`projects.${i}.title`)} onValue={value => textEditing.onChange(`projects.${i}.title`, content => ({ ...content, projects: content.projects.map((item, index) => index === i ? { ...item, title: value } : item) }))} /></h3><p><InlineField path={`projects.${i}.description`} label={`${i + 1}번째 사진 설명`} value={p.description} max={200} multiline placeholder="사진에 담긴 내용을 소개해주세요." disabled={disabled} error={issueFor(`projects.${i}.description`)} onValue={value => textEditing.onChange(`projects.${i}.description`, content => ({ ...content, projects: content.projects.map((item, index) => index === i ? { ...item, description: value } : item) }))} /></p><ItemTools label="사진과 사례" index={i} total={c.projects.length} disabled={disabled} onMove={direction => moveList("projects", i, direction)} onDelete={() => { if (window.confirm(`${i + 1}번째 사진과 사례를 초안에서 삭제할까요?`)) textEditing.onChange("projects", content => ({ ...content, projects: content.projects.filter((_, index) => index !== i) })); }} /></> : <><h3>{p.title}</h3>{p.description && <p>{p.description}</p>}</>}</article>)}{photoEditing && projects.length < MAX_PHOTOS && <article><EditablePhoto target="new-project" image={null} label="새 소개 사진" className="project-photo" editing={photoEditing} /><p>사진을 넣어 사례를 추가하세요. 최대 {MAX_PHOTOS}개까지 담을 수 있어요.</p></article>}</div>{!editing && projects.length > photoCount && <button className="gallery-more" onClick={()=>setPhotoCount(n=>n+12)}>사진 더 보기 ({photoCount}/{projects.length})</button>}</section>),
  };
  const shownLinks = textEditing ? c.links : c.links.filter(l => l.label && l.url);
  return <><div onClick={navigate} className={`business-site ${signature ? "profile-site" : ""} ${preview ? "is-preview" : ""} ${isExample ? "is-example" : ""} ${photoEditing ? "photo-edit-mode" : ""} ${textEditing ? "text-edit-mode" : ""}`} style={{ "--accent": color.value, "--accent-soft": color.soft } as CSSProperties}>
    <PageTag id={anchor("business-top")} className="business-main">
    <SiteRegion section="top" template={layout.top} editing={editing}>
    {signature ? <>
      <ProfileCover content={c} src={c.hero ? imageSource(c.hero) : undefined} priority anchor={anchor} logo={logoImage} sections={sections}
        photo={photoEditing && <EditablePhoto target="hero" image={c.hero} src={c.hero ? imageSource(c.hero) : undefined} label="대표 사진" position={c.heroPosition} editing={photoEditing} editPath="hero" />}
        fields={textEditing ? {
          name: nameInput("-title"),
          role: <InlineField path="specialty" label="직업 또는 전문 분야" value={c.specialty ?? ""} max={60} disabled={disabled} placeholder={c.industry || "직업 또는 전문 분야"} onValue={value => textEditing.onChange("specialty", content => ({ ...content, specialty: value }))} />,
          tagline: <InlineField path="tagline" label="한 줄 소개" value={c.tagline} max={80} multiline disabled={disabled} error={issueFor("tagline")} placeholder="어떤 일을 하시나요?" onValue={value => setText("tagline", value)} />,
        } : undefined} />
      {textEditing && <label className="pc-settings">페이지 용도
        <select data-edit-path="industry" value={c.industry} disabled={disabled} onChange={e => { const industry = e.target.value as SiteContent["industry"]; textEditing.onChange("industry", content => ({ ...content, industry })); }}>
          <option value="">선택해주세요</option>{INDUSTRIES.map(item => <option key={item}>{item}</option>)}
        </select>{issueFor("industry")}
      </label>}
    </> : <><header className="business-header"><div className="business-shell business-nav"><div className="business-brand-wrap">{editing ? <>{logoImage}{textEditing ? nameInput("-brand", false) : <a href={`#${anchor("business-top")}`} className="business-brand"><span>{c.name || (preview ? "이름을 입력해주세요" : "")}</span></a>}</> : <a href={`#${anchor("business-top")}`} className="business-brand">{logoImage}<span>{c.name || (preview ? "이름을 입력해주세요" : "")}</span></a>}</div><nav className="business-desktop-nav" aria-label="홈페이지 메뉴">{sections.map(s => <a key={s.id} href={`#${anchor(s.id)}`}>{s.label}</a>)}{c.phone && contact(phoneHref(c.phone), <><Phone size={16} />전화 문의</>)}</nav><button className="business-menu button-icon" aria-label={menu ? "메뉴 닫기" : "메뉴 열기"} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button></div>{menu && <nav className="business-mobile-menu" aria-label="모바일 홈페이지 메뉴">{sections.map(s => <a key={s.id} href={`#${anchor(s.id)}`} onClick={() => setMenu(false)}>{s.label}</a>)}</nav>}</header>
    <section className="business-hero business-shell"><div className="business-hero-copy"><p className="business-label">{textEditing ? <span className="inline-label-row"><label className="inline-field"><select data-edit-path="industry" aria-label="페이지 용도" value={c.industry} disabled={disabled} aria-invalid={issueFor("industry") ? true : undefined} onChange={event => textEditing.onChange("industry", content => ({ ...content, industry: event.target.value as SiteContent["industry"] }))}><option value="">페이지 용도</option>{INDUSTRIES.map(item => <option key={item} value={item}>{item}</option>)}</select>{issueFor("industry") && <span className="inline-field-error" role="alert">{issueFor("industry")}</span>}</label><InlineField path="region" label="활동 지역" value={c.region} max={50} placeholder="예: 서울 / 온라인" disabled={disabled} error={issueFor("region")} onValue={value => setText("region", value)} /></span> : ([c.industry, c.region].filter(Boolean).join(" · ") || (preview ? "페이지 용도 · 활동 지역" : ""))}</p><h1>{textEditing ? nameInput("-title") : (c.name || (preview ? "나만의 페이지 이름을\n알려주세요." : ""))}</h1><p className="business-tagline">{textEditing ? <InlineField path="tagline" label="한 줄 소개" value={c.tagline} max={80} placeholder="나와 나의 활동을 한 줄로 소개해주세요." disabled={disabled} error={issueFor("tagline")} onValue={value => setText("tagline", value)} /> : (c.tagline || (preview ? "나와 나의 활동을 한 줄로 소개해주세요." : ""))}</p><div className="contact-buttons">{c.inquiryEnabled !== false && <a className="business-button primary" href={`#${anchor("inquiry")}`}>문의 남기기</a>}{c.phone ? contact(phoneHref(c.phone), <><Phone size={18} />전화 문의</>) : preview && !isExample && <span className="preview-contact">전화번호를 입력하면 문의 버튼이 생겨요.</span>}{c.kakao && contact(c.kakao, <><MessageCircle size={18} />카카오톡 상담</>, "secondary")}</div></div>{photoEditing ? <EditablePhoto target="hero" image={c.hero} src={c.hero ? imageSource(c.hero) : undefined} label="대표 사진" className="business-hero-image" position={c.heroPosition} editing={photoEditing} editPath="hero" /> : <div className="business-hero-image">{c.hero ? <img src={imageSource(c.hero)} alt={`${c.name} 대표 사진`} width={c.hero.width} height={c.hero.height} fetchPriority="high" style={imageStyle(c.hero, c.heroPosition)} /> : preview && <div className="image-placeholder"><ImageIcon size={34} strokeWidth={1} /><p>나를 표현하는 사진을 더해보세요.</p><span>등록한 대표 사진이 이곳에 보여요.</span></div>}</div>}</section></>}
    </SiteRegion>
    {navigation}
    {(!tabs || active!=="contact") && <SiteRegion section="middle" template={layout.middle} editing={editing}>
      {sections.map(({id}) => id!=="contact" && visible(id) && <Fragment key={id}>{middleSections[id]}</Fragment>)}
    </SiteRegion>}
    <div hidden={!visible("contact")}>
    <SiteRegion section="bottom" template={layout.bottom} editing={editing}>
    <section id={anchor("contact")} className="business-contact"><div className="business-shell">{wrap("p", "section-kicker", heading("contactKicker", "CONTACT", "연락 영역 작은 제목", 30))}{wrap("h2", "preserve-lines", heading("contactTitle", copy.contactTitle, "연락 영역 제목", 80, true))}{wrap("p", "contact-intro", heading("contactIntro", copy.contactIntro, "연락 영역 안내 문구", 200, true))}<div className="business-contact-grid"><dl><div><dt>이름</dt><dd>{c.name || (preview ? "이름 입력 전" : "")}</dd></div>{(textEditing || c.phone) && <div><dt>전화번호</dt><dd>{textEditing ? <InlineField path="phone" type="tel" label="전화번호" value={c.phone} max={24} placeholder="010-1234-5678" disabled={disabled} error={issueFor("phone")} onValue={value => setText("phone", value)} /> : <span className="selectable">{c.phone}</span>}</dd></div>}{(textEditing || c.region) && <div><dt>{copy.region}</dt><dd>{textEditing ? <InlineField path="region" idSuffix="-contact" showError={false} label="활동 지역" value={c.region} max={50} placeholder="예: 서울 / 온라인" disabled={disabled} onValue={value => setText("region", value)} /> : c.region}</dd></div>}{(textEditing || c.address) && <div><dt>주소</dt><dd>{textEditing ? <InlineField path="address" label="주소" value={c.address} max={200} placeholder="공개하고 싶은 주소" disabled={disabled} error={issueFor("address")} onValue={value => setText("address", value)} /> : c.address}</dd></div>}{(textEditing || c.hours) && <div><dt>활동·운영 시간</dt><dd>{textEditing ? <InlineField path="hours" label="활동·운영 시간" value={c.hours} max={100} placeholder="예: 평일 09:00–18:00" disabled={disabled} error={issueFor("hours")} onValue={value => setText("hours", value)} /> : c.hours}</dd></div>}{shownLinks.map((l, i) => <div key={l.id}><dt>{textEditing ? <InlineField path={`links.${i}.label`} label={`${i + 1}번째 링크 이름`} value={l.label} max={40} placeholder="링크 이름" disabled={disabled} error={issueFor(`links.${i}.label`)} onValue={value => textEditing.onChange(`links.${i}.label`, content => ({ ...content, links: content.links.map((item, index) => index === i ? { ...item, label: value } : item) }))} /> : l.label}</dt><dd>{textEditing ? <><InlineField path={`links.${i}.url`} type="url" label={`${i + 1}번째 링크 주소`} value={l.url} max={2000} placeholder="https://" disabled={disabled} error={issueFor(`links.${i}.url`)} onValue={value => textEditing.onChange(`links.${i}.url`, content => ({ ...content, links: content.links.map((item, index) => index === i ? { ...item, url: value } : item) }))} /><button type="button" className="inline-remove" disabled={disabled} onClick={() => textEditing.onChange("links", content => ({ ...content, links: content.links.filter(item => item.id !== l.id) }))}><Trash2 size={15} />링크 삭제</button></> : preview || isExample ? <button className="text-link" onClick={() => showDestination(l.url)}>{l.label}<ExternalLink size={14} /></button> : <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-link">{l.label}<ExternalLink size={14} /></a>}</dd></div>)}</dl>{textEditing && c.links.length < 3 && <button type="button" className="inline-add" disabled={disabled} onClick={() => textEditing.onChange("links", content => content.links.length >= 3 ? content : { ...content, links: [...content.links, { id: crypto.randomUUID(), label: "", url: "" }] })}><Plus size={17} />외부 링크 추가</button>}<div className="business-contact-action">{wrap("h3", undefined, heading("contactActionTitle", "이야기를 들려주세요.", "연락 카드 제목", 40))}{wrap("p", undefined, heading("contactActionText", "작은 궁금증부터 편하게 연락해주세요.", "연락 카드 문구", 100))}<div className="contact-buttons">{signature && c.inquiryEnabled !== false && <a className="business-button primary" href={`#${anchor("inquiry")}`}>문의 남기기</a>}{c.phone && contact(phoneHref(c.phone), <><Phone size={18} />전화 문의</>)}{c.kakao && contact(c.kakao, <><MessageCircle size={18} />카카오톡 상담</>, "secondary")}</div></div></div>{textEditing && <div className="inline-extra"><div><span className="inline-extra-label">카카오톡 상담 주소</span><InlineField path="kakao" type="url" label="카카오톡 상담 주소" value={c.kakao} max={2000} placeholder="https://pf.kakao.com/채널주소" disabled={disabled} error={issueFor("kakao")} onValue={value => setText("kakao", value)} /></div><fieldset className="inquiry-inline" data-edit-path="inquiryEnabled"><legend>문의하기</legend>{[{ enabled: true, title: "문의하기 사용" }, { enabled: false, title: "문의하기 사용 안 함" }].map(option => <label key={String(option.enabled)}><input type="radio" name={`inquiry-${instance}`} checked={(c.inquiryEnabled !== false) === option.enabled} disabled={disabled} onChange={() => textEditing.onChange("inquiryEnabled", content => ({ ...content, inquiryEnabled: option.enabled }))} />{option.title}</label>)}</fieldset></div>}{c.inquiryEnabled !== false && <InquiryForm eventTarget={inquiryTarget} siteName={c.name} slug={slug} mode={isExample ? "example" : preview ? "preview" : "public"} anchorId={anchor("inquiry")} intro={{ kicker: heading("inquiryKicker", "INQUIRY", "문의 양식 작은 제목", 30), title: heading("inquiryTitle", INQUIRY_TITLE, "문의 양식 제목", 80, true), text: heading("inquiryIntro", "내용을 확인한 뒤 남겨주신 연락처로 답변드릴게요.", "문의 양식 안내 문구", 200, true) }} />}</div></section>
    </SiteRegion></div>
    <footer className="business-footer business-shell"><strong>{c.name}</strong>{preview ? <button className="text-link" onClick={() => showDestination("/")}>{BRAND.name}로 만든 홈페이지</button> : <Link href="/">{BRAND.name}로 만든 홈페이지</Link>}</footer>
    </PageTag>
    {preview && !editing && c.phone && <div className="business-mobile-contact" aria-hidden={lightbox !== null ? true : undefined}>{contact(phoneHref(c.phone), <><Phone size={18} />전화 문의</>)}{c.kakao && contact(c.kakao, <><MessageCircle size={18} />카카오톡 상담</>, "secondary")}</div>}
    <Dialog open={lightbox !== null} onOpenChange={open => { if (!open) setLightbox(null); }}><DialogContent className="lightbox" onCloseAutoFocus={event => { event.preventDefault(); projectButtons.current[lastFocus.current]?.focus({preventScroll:true}); }} onKeyDown={event => { if (event.key === "ArrowRight") moveImage(1); if (event.key === "ArrowLeft") moveImage(-1); }}>{selected?.image && <><img src={imageSource(selected.image)} alt={selected.title} /><div className="lightbox-caption"><div><DialogTitle>{selected.title}</DialogTitle><DialogDescription>{selected.description || "작업 사진 확대 보기"}</DialogDescription></div>{projects.length > 1 && <div className="lightbox-controls"><button aria-label="이전 사진" className="button-icon" onClick={() => moveImage(-1)}><ChevronLeft /></button><span aria-live="polite">{lightbox! + 1} / {projects.length}</span><button aria-label="다음 사진" className="button-icon" onClick={() => moveImage(1)}><ChevronRight /></button></div>}</div></>}</DialogContent></Dialog>
    <Dialog open={destination !== null} onOpenChange={open => { if (!open) setDestination(null); }}><DialogContent onCloseAutoFocus={event => { event.preventDefault(); destinationFocus?.focus(); }}><DialogTitle>{isExample ? "방문자는 이렇게 연결될 수 있어요." : "미리보기에서는 연결되지 않아요."}</DialogTitle><DialogDescription>{isExample ? "실제 홈페이지에서는 등록한 연락처나 외부 링크로 연결돼요. 지금은 체험용 예시라 실제 연락이 시작되지 않아요." : "공개 홈페이지에서는 아래 주소로 연결돼요."}</DialogDescription>{isExample ? <Link className="business-button example-dialog-cta" href="/signup">내 홈페이지 만들기</Link> : <p className="destination-url">{destination}</p>}</DialogContent></Dialog>
  </div>{!preview && c.phone && <div className="business-mobile-contact public-mobile-contact" style={{ "--accent": color.value, "--accent-soft": color.soft } as CSSProperties} aria-hidden={lightbox !== null ? true : undefined}>{contact(phoneHref(c.phone), <><Phone size={18} />전화 문의</>)}{c.kakao && contact(c.kakao, <><MessageCircle size={18} />카카오톡 상담</>, "secondary")}</div>}</>;
}

function SiteRegion({ section, template, editing, children }: { section: SiteSection; template: string; editing?: boolean; children: ReactNode }) {
  const name = SECTION_TEMPLATES[section].find(item => item.id === template)?.name;
  return <div className={`site-region region-${section} layout-${template} ${editing ? "is-editable" : ""}`} data-site-section={section} data-template={template}>
    {editing && <div className="region-caption"><strong>{SECTION_INFO[section].label}</strong><span>{name}</span></div>}
    <div className="region-content">{children}</div>
  </div>;
}

function InlineField({ path, value, onValue, max, placeholder, label, multiline = false, type = "text", className = "", disabled = false, error, idSuffix = "", showError = true }: {
  path: string; value: string; onValue: (value: string) => void; max?: number; placeholder?: string; label: string; multiline?: boolean; type?: string; className?: string; disabled?: boolean; error?: string; idSuffix?: string; showError?: boolean;
}) {
  const id = `edit-${path.replaceAll(".", "-")}${idSuffix}`;
  const shared = { id, "data-edit-path": path, "aria-label": label, value, maxLength: max, placeholder, disabled, autoComplete: "off", "aria-invalid": showError && error ? true : undefined, "aria-describedby": showError && error ? `${id}-error` : undefined, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onValue(event.target.value) };
  return <span className={`inline-field ${className}`.trim()}>{multiline ? <textarea {...shared} rows={4} /> : <input {...shared} type={type} />}{showError && error && <span id={`${id}-error`} className="inline-field-error" role="alert">{error}</span>}</span>;
}

function ItemTools({ label, index, total, disabled, onMove, onDelete }: { label: string; index: number; total: number; disabled: boolean; onMove: (direction: number) => void; onDelete: () => void }) {
  return <div className="inline-item-tools"><button type="button" disabled={disabled || index === 0} aria-label={`${index + 1}번째 ${label} 위로 이동`} onClick={() => onMove(-1)}><ChevronUp size={18} /></button><button type="button" disabled={disabled || index === total - 1} aria-label={`${index + 1}번째 ${label} 아래로 이동`} onClick={() => onMove(1)}><ChevronDown size={18} /></button><button type="button" disabled={disabled} aria-label={`${index + 1}번째 ${label} 삭제`} onClick={onDelete}><Trash2 size={16} />삭제</button></div>;
}
