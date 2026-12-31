import type { SiteContent, SiteImage } from "./schema";
import type { Navigation } from "./site-structure";

export const MAX_PHOTOS = 60;
export const MAX_EVENTS = 50;
export const classicPanes = ["about", "career", "services", "projects", "schedule"] as const;
export const paneKeys = [...classicPanes, "reviews", "faq"] as const;
export type Pane = (typeof paneKeys)[number];
export type PageSection = Pane | "contact";
export type BlockId = `block-${string}`;
export type SectionId = PageSection | BlockId;
export type SitePart = SectionId | "hero";
export const repeatable = ["about", "services", "projects", "career", "faq", "reviews"] as const;
export type Repeatable = (typeof repeatable)[number];
export const MAX_BLOCKS = 20;
export function isBlock(id: SitePart): id is BlockId {
  return id.startsWith("block-");
}
export const labels: Record<PageSection, string> = {
  about: "소개",
  career: "경력",
  services: "전문 분야",
  projects: "포트폴리오",
  schedule: "일정",
  reviews: "후기",
  faq: "자주 묻는 질문",
  contact: "문의",
};

export function navigationFor(c: SiteContent): Navigation {
  const nav = c.navigation;
  if (nav) {
    // Complete older menus without changing their saved order or exposing empty pages.
    const missing = paneKeys.filter((key) => !nav.order.includes(key));
    return missing.length ? { ...nav, order: [...nav.order, ...missing] } : nav;
  }
  return {
    mode: "scroll",
    names: {},
    hidden: [],
    order:
      c.layout?.middle === "gallery"
        ? ["projects", ...paneKeys.filter((k) => k !== "projects")]
        : [...paneKeys],
  };
}

export function sectionOrder(c: SiteContent): SectionId[] {
  const nav = navigationFor(c);
  const order = [...nav.order];
  if (!order.includes("contact")) order.push("contact");
  if (nav.mode === "tabs" && nav.groups) {
    return order
      .filter((id) => !nav.groups?.[id])
      .flatMap((root) => [root, ...order.filter((id) => nav.groups?.[id] === root)]);
  }
  return order;
}

// Should a page heading be hidden or empty, its children remain reachable.
export function pageFor(
  c: SiteContent,
  id: SectionId,
  visible: SectionId[] = sectionsFor(c, false),
): SectionId {
  const parent = c.navigation?.mode === "tabs" && c.navigation.groups?.[id];
  return parent && visible.includes(parent) ? parent : id;
}

// Page controls move a whole page. A child only moves among other
// children of its own page, keeping the entry point of the page stable.
export function sectionPeers(c: SiteContent, id: SectionId, order: SectionId[], visible = order) {
  if (c.navigation?.mode !== "tabs" || !c.navigation.groups) return order;
  const root = pageFor(c, id, visible);
  return root === id
    ? order.filter((key) => pageFor(c, key, visible) === key)
    : order.filter((key) => c.navigation?.groups?.[key] === root);
}

export function menuSections(c: SiteContent, visible: SectionId[] = sectionsFor(c, false)) {
  const nav = navigationFor(c);
  const hidden = nav.mode === "tabs" ? nav.pageHidden : nav.menuHidden;
  return visible.filter((id) => !hidden?.includes(id) && pageFor(c, id, visible) === id);
}

export const MENU_FOLD_AT = { items: 9, characters: 37 } as const;

export function menuDisplay(items: { label: string }[]) {
  const characters = items.reduce((sum, item) => sum + item.label.length, 0);
  return {
    characters,
    compact: items.length >= MENU_FOLD_AT.items || characters >= MENU_FOLD_AT.characters,
  };
}

export function kindFor(c: SiteContent, id: SitePart): PageSection | "hero" {
  return isBlock(id) ? (c.blocks?.find((b) => b.id === id)?.kind ?? "about") : id;
}

export function labelFor(c: SiteContent, id: SitePart) {
  if (id === "hero") return "표지";
  return c.navigation?.names[id]?.trim() || labels[kindFor(c, id) as PageSection];
}

// Give the renderer and editor the same view of one section. Extra sections
// own only their fields. Identity, links and the site-wide palette stay shared.
export function sectionView(c: SiteContent, id: SitePart): SiteContent {
  if (!isBlock(id)) return c;
  const block = c.blocks?.find((b) => b.id === id);
  if (!block) return c;
  const { data } = block;
  return {
    ...c,
    ...data,
    headings: data.headings,
    sectionPhotos: data.sectionPhotos,
    aboutLayout: data.aboutLayout,
    serviceLayout: data.serviceLayout,
    reviewLayout: data.reviewLayout,
    gallery: data.gallery,
    featureGallery: data.featureGallery,
    featureGalleryCount: data.featureGalleryCount,
    featureGalleryStyle: data.featureGalleryStyle,
    illustrate: false,
  };
}

export function hasContent(c: SiteContent, id: SectionId) {
  if (c.objects?.some((o)=>o.part===id && (o.type==="image" || o.text.trim()))) return true;
  const view = sectionView(c, id);
  const kind = kindFor(c, id);
  // An explicitly added calendar is useful even before the first event.
  if (kind === "schedule" && view.scheduleView === "calendar") return true;
  // An explicitly inserted photo-and-text slide can contain just a photo.
  // Borrowed template illustrations must never create a new public section.
  if (kind === "about" && isBlock(id) && (view.sectionPhotos?.about || view.headings?.aboutTitle?.trim())) return true;
  if (kind === "contact") {
    return (
      !view.designVersion ||
      view.inquiryEnabled !== false ||
      !!(
        view.phone ||
        view.kakao ||
        view.email ||
        view.businessInfo ||
        view.address ||
        view.hours ||
        view.region ||
        view.links.length ||
        view.headings?.contactTitle ||
        view.headings?.contactIntro
      )
    );
  }
  return kind === "hero" || (kind === "about" ? !!view.about.trim() : !!view[kind]?.length);
}

export function sectionsFor(c: SiteContent, editing: boolean): SectionId[] {
  const nav = navigationFor(c);
  return sectionOrder(c).filter((id) => !nav.hidden.includes(id) && (editing || hasContent(c, id)));
}

// Include recoverable rows at their original position in the editor map.
// A cleared built-in section still has an internal slot in the legacy schema.
export function editorSections(c: SiteContent) {
  const nav = navigationFor(c);
  return sectionOrder(c).filter((id) => {
    if (nav.pendingRemoval?.includes(id) || isBlock(id) || nav.included?.includes(id)) return true;
    if (id !== "contact") return hasContent(c, id);
    return (
      !nav.hidden.includes(id) || c.inquiryEnabled !== false ||
      !!(c.phone || c.address || c.hours || c.kakao || c.email || c.links.length || c.businessInfo ||
        nav.names.contact || c.headings?.contactTitle || c.headings?.contactIntro)
    );
  });
}

// A hidden section must also disappear from the public document and media allowlist.
export function onlyVisible(content: SiteContent): SiteContent {
  const hidden = content.navigation?.hidden;
  if (!hidden?.length) return content;
  const result = { ...content };
  const photos = { ...content.sectionPhotos };
  const headings = { ...content.headings };
  const names = { ...content.navigation?.names };
  for (const id of hidden) {
    delete names[id];
    if (isBlock(id)) continue;
    if (id === "contact") {
      result.phone = result.address = result.kakao = result.hours = "";
      delete result.email;
      delete result.businessInfo;
      result.links = [];
      result.inquiryEnabled = false;
      for (const key of Object.keys(headings) as (keyof typeof headings)[]) {
        if (/^(contact|inquiry)/.test(key)) delete headings[key];
      }
      continue;
    }
    if (id === "about" || id === "career" || id === "schedule") delete photos[id];
    if (id === "schedule") {
      delete result.scheduleView;
      delete result.schedulePurpose;
    }
    if (id === "about") result.about = "";
    else result[id] = [];
    for (const key of Object.keys(headings) as (keyof typeof headings)[]) {
      if (key.startsWith(id)) delete headings[key];
    }
  }
  if (result.objects) {
    result.objects = result.objects.filter((o)=>o.part==="hero" || !hidden.includes(o.part));
    if (!result.objects.length) delete result.objects;
  }
  if (result.actions)
    result.actions = result.actions.filter(
      (action) => action.target === "external" || !hidden.includes(action.target),
    );
  if (result.blocks) result.blocks = result.blocks.filter((b) => !hidden.includes(b.id));
  if (result.navigation) {
    const keep = (id: SectionId) => !(isBlock(id) && hidden.includes(id));
    const nav = result.navigation;
    result.navigation = {
      ...nav,
      names,
      order: nav.order.filter(keep),
      hidden: nav.hidden.filter(keep),
      ...(nav.menuHidden && { menuHidden: nav.menuHidden.filter(keep) }),
      ...(nav.pageHidden && { pageHidden: nav.pageHidden.filter(keep) }),
      ...(nav.included && { included: nav.included.filter(keep) }),
      ...(nav.groups && {
        groups: Object.fromEntries(
          Object.entries(nav.groups).filter(
            ([child, parent]) => keep(child as SectionId) && parent && keep(parent),
          ),
        ),
      }),
    };
    delete result.navigation.pendingRemoval;
  }
  if (result.surfaces) {
    result.surfaces = { ...result.surfaces };
    for (const key of hidden) delete result.surfaces[key];
  }
  if (result.sectionPhotos) result.sectionPhotos = photos;
  if (result.headings) result.headings = headings;
  return result;
}

// null is an explicit removal. Only unassigned slots can borrow a visible portfolio photo.
export function illustrationFor(c: SiteContent, assigned: SiteImage | null | undefined, index: number) {
  if (assigned !== undefined) return assigned;
  if (!c.illustrate || c.navigation?.hidden.includes("projects")) return undefined;
  return c.projects[index]?.image;
}

// A generated action should become editable without changing its destination.
export function defaultCoverAction(c: SiteContent) {
  const menu = sectionsFor(c, false);
  const target: SectionId | undefined =
    menu[0] === "schedule" ? "schedule" : menu.includes("projects") ? "projects" : menu[0];
  if (!target) return;
  return { label: labelFor(c, target) + (target === "contact" ? "하기" : " 보기"), target };
}
