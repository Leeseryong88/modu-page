import type { SiteContent } from "./schema";

// Only the public snapshot enters this function. Never rewrite a draft or
// share its baseline. Old publications without notices keep their exact view.
export function visitorView(content: SiteContent, fields?: string[]): SiteContent {
  if (!fields) return content;
  const sample = new Set(fields);
  const shown = { ...content };
  // Sample destinations must never receive a visitor's call or inquiry.
  // Leave the owner's own contact details and the built-in form available.
  if (sample.has("contact.phone")) shown.phone = "";
  if (sample.has("contact.kakao")) shown.kakao = "";
  if (sample.has("contact.email")) delete shown.email;
  if (sample.has("contact.address")) shown.address = "예시 주소 · " + content.address;
  if (sample.has("contact.businessInfo")) shown.businessInfo = "예시 사업자 정보 · " + content.businessInfo;
  shown.links = content.links.filter(
    (link, i) => link.label && link.url && !sample.has("contact.links." + i + ".url"),
  );
  if (content.actions)
    shown.actions = content.actions.filter(
      (action, i) => action.target !== "external" || !sample.has("hero.actions." + i + ".url"),
    );
  if (content.schedule)
    shown.schedule = content.schedule.map((event) =>
      sample.has("schedule.schedule." + event.id + ".url") ? { ...event, url: "" } : event,
    );
  if (content.objects)
    shown.objects = content.objects.map((item) => {
      if (!sample.has(item.part + ".objects." + item.id + ".replace")) return item;
      return item.type === "text"
        ? { ...item, text: "예시 · " + item.text }
        : { ...item, alt: "예시 · " + item.alt };
    });

  // Ignore empty editor rows. Never show a made-up testimonial as genuine.
  function rows<T extends Partial<SiteContent>>(data: T, part: string) {
    const next = { ...data };
    if (data.reviews)
      next.reviews = data.reviews
        .map((row, i) => {
          const prefix = part + ".reviews." + i + ".";
          return ["quote", "author", "role"].some((key) => sample.has(prefix + key))
            ? { ...row, quote: row.quote && "예시 후기 · " + row.quote }
            : row;
        })
        .filter((row) => row.quote && row.author);
    if (data.faq) next.faq = data.faq.filter((row) => row.question && row.answer);
    if (data.career) next.career = data.career.filter((row) => row.title || row.period || row.detail);
    if (data.services)
      next.services = data.services.filter((row) => row.title || row.image || row.description || row.meta);
    return next;
  }
  if (content.highlights) shown.highlights = content.highlights.filter((row) => row.value && row.label);
  if (content.blocks)
    shown.blocks = content.blocks.map((block) => ({ ...block, data: rows(block.data, block.id) }));
  return rows(shown, "reviews");
}
