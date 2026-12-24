import { z } from "zod";
import type { SiteContent, SiteImage } from "./schema";

export const MAX_PHOTOS = 60;
export const MAX_EVENTS = 50;
const classicPanes = ["about", "career", "services", "projects", "schedule"] as const;
export const paneKeys = [...classicPanes, "reviews", "faq"] as const;
export type Pane = typeof paneKeys[number];
export type PageSection = Pane | "contact";
export type SitePart = PageSection | "hero";
export const labels: Record<PageSection,string> = {
  about: "소개", career: "경력", services: "전문 분야", projects: "포트폴리오", schedule: "일정", reviews: "후기", faq: "자주 묻는 질문", contact: "문의",
};
const pane = z.enum(paneKeys);
const unique = (list: Pane[]) => new Set(list).size === list.length;
export const navigationSchema = z.object({
  mode: z.enum(["scroll","tabs"]),
  order: z.array(pane).min(classicPanes.length).max(paneKeys.length).refine(unique)
    .refine(order=>classicPanes.every(p=>order.includes(p))),
  hidden: z.array(pane).max(paneKeys.length).refine(unique),
  names: z.partialRecord(z.enum([...paneKeys,"contact"]),z.string().trim().max(12)),
}).strict();
export type Navigation = z.infer<typeof navigationSchema>;
export const gallerySchema = z.enum(["classic","tiles","masonry","feature"]);
const time = z.union([z.literal(""),z.iso.time({precision:-1})]);
export const eventSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1,"일정 이름을 입력하세요.").max(70),
  date: z.iso.date("날짜를 선택하세요."),
  until: z.union([z.literal(""),z.iso.date()]),
  start: time, end: time,
  place: z.string().trim().max(80),
  detail: z.string().trim().max(300),
  url: z.string().trim().max(500).refine(value => {
    if (!value) return true;
    try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password; }
    catch { return false; }
  },"신청 링크는 https://로 시작하는 주소를 입력하세요."),
  status: z.enum(["open","closed","notice"]),
}).strict().refine(e => !e.until || e.until >= e.date,{ message:"마지막 날짜는 시작일 이후로 정해주세요.", path:["until"] })
  .refine(e => !e.end || (e.start && ((e.until && e.until > e.date) || e.start < e.end)),{message:"시작 시각을 입력하고 종료 시각을 확인하세요.",path:["end"]});
export const scheduleSchema = z.array(eventSchema).max(MAX_EVENTS).refine(list => new Set(list.map(e => e.id)).size === list.length);
export type SiteEvent = z.infer<typeof eventSchema>;

export function navigationFor(c: SiteContent): Navigation {
  const nav = c.navigation;
  if (nav) {
    // Complete older menus without changing their saved order or exposing empty pages.
    const missing = paneKeys.filter(key => !nav.order.includes(key));
    return missing.length ? { ...nav, order: [...nav.order, ...missing] } : nav;
  }
  return {mode:"scroll",names:{},hidden:[],order:c.layout?.middle==="gallery"
    ? ["projects", ...paneKeys.filter(k=>k!=="projects")] : [...paneKeys]};
}
export function hasContent(c: SiteContent, key: PageSection) {
  return key === "contact" || (key === "about" ? !!c.about.trim() : !!c[key]?.length);
}
export function sectionsFor(c: SiteContent, editing: boolean): PageSection[] {
  const nav = navigationFor(c);
  return [...nav.order.filter(id => !nav.hidden.includes(id) && (editing || hasContent(c,id))), "contact"];
}

// A hidden section must also disappear from the public document and media allowlist.
export function onlyVisible(content: SiteContent): SiteContent {
  const hidden = content.navigation?.hidden;
  if (!hidden?.length) return content;
  const result = {...content};
  const photos = {...content.sectionPhotos};
  const headings = {...content.headings};
  const names = {...content.navigation?.names};
  for (const id of hidden) {
    delete names[id];
    if (id === "about" || id === "career" || id === "schedule") delete photos[id];
    if (id === "about") result.about = "";
    else result[id] = [];
    for (const key of Object.keys(headings) as (keyof typeof headings)[]) {
      if (key.startsWith(id)) delete headings[key];
    }
  }
  if (result.actions) result.actions = result.actions.filter(action =>
    action.target==="external" || action.target==="contact" || !hidden.includes(action.target));
  if (result.navigation) result.navigation = {...result.navigation,names};
  if (result.sectionPhotos) result.sectionPhotos = photos;
  if (result.headings) result.headings = headings;
  return result;
}
export function reveal(c: SiteContent, key: Pane) {
  const nav = navigationFor(c);
  return nav.hidden.includes(key) ? { ...c, navigation: { ...nav, hidden: nav.hidden.filter(id => id !== key) } } : c;
}
// null is an explicit removal. Only unassigned slots can borrow a visible portfolio photo.
export function illustrationFor(c:SiteContent, assigned:SiteImage|null|undefined, index:number) {
  if (assigned !== undefined) return assigned;
  if (!c.illustrate || c.navigation?.hidden.includes("projects")) return undefined;
  return c.projects[index]?.image;
}

export function appendPhotos(c: SiteContent, images: SiteImage[]) {
  const seen = new Set(c.projects.map(item => item.image?.id));
  const fresh = images.filter(image => !seen.has(image.id) && seen.add(image.id)).slice(0,MAX_PHOTOS - c.projects.length);
  return { ...c, projects: [...c.projects, ...fresh.map((image,i) => ({
    id: crypto.randomUUID(), title: `작업 ${String(c.projects.length + i + 1).padStart(2,"0")}`, description: "", image,
  }))] };
}


export const designs = [
  {id:"cinema",name:"시네마",hint:"인물과 이야기를 담은 한 페이지",gallery:"classic",color:"charcoal",layout:{top:"cinema",middle:"list",bottom:"compact"}},
  {id:"ocean",name:"오션",hint:"활동 사진과 일정을 담은 클래스",gallery:"tiles",color:"navy",layout:{top:"ocean",middle:"gallery",bottom:"banner"}},
  {id:"studio",name:"스튜디오",hint:"작품을 먼저 보여주는 포트폴리오",gallery:"masonry",color:"brown",layout:{top:"studio",middle:"story",bottom:"compact"}},
  {id:"motion",name:"모션",hint:"수업 소개와 상담 신청을 담은 코치 사이트",gallery:"tiles",color:"green",layout:{top:"motion",middle:"cards",bottom:"banner"}},
] as const;

export function applyDesign(content: SiteContent, design: typeof designs[number]): SiteContent {
  // Freeze the effective order before changing the legacy layout used to infer it.
  return {...content,navigation:navigationFor(content),layout:design.layout,color:design.color,gallery:design.gallery};
}
export function partFor(path: string): SitePart {
  const field = path.replace(/^(headings|sectionPhotos)\./,"");
  return paneKeys.find(id=>field.startsWith(id)) ??
    (/^(contact|inquiry|phone|address|hours|links|kakao)/.test(field) ? "contact" : "hero");
}
