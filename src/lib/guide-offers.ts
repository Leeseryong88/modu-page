import type { StartPreferences } from "./personalize";

type Row = Omit<NonNullable<StartPreferences["offers"]>[number], "id">;
type Parsed = { rows: Row[]; error: string };

// Only separate columns explicitly supplied by the owner. A plain Korean
// price at the end is unambiguous, unlike a year, serving count or class size.
export function readOfferList(text: string, available: number): Parsed {
  const fail = (error: string) => ({ rows: [], error });
  if (text.length > 3600) return fail("한 번에 3,600자까지 붙여넣을 수 있어요.");
  const rows: Row[] = [];
  const lines = text.split(/\r\n?|\n/);
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const cells = line.split(line.includes("\t") ? "\t" : /[|｜]/).map(value => value.trim());
    const at = (index + 1) + "번째 줄";
    if (cells.length > 3) return fail(at + "은 이름, 세부 정보, 설명까지 세 칸으로 나눠 주세요.");
    let [title, meta = ""] = cells;
    const description = cells[2] || "";
    if (!rows.length && /^(항목 이름|항목|메뉴명|메뉴|상품명|이름)$/.test(title)
      && /^(가격|금액|요금|세부 정보|대상)$/.test(meta) && (!description || /^(설명|자세한 설명)$/.test(description))) continue;
    if (cells.length === 1) {
      const parts = /^(.+?)\s+((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*원)$/.exec(title);
      if (parts) [, title, meta] = parts;
    }
    if (!title) return fail(at + "에 항목 이름을 적어 주세요.");
    if (title.length > 30) return fail(at + "의 이름을 30자 이내로 줄여 주세요.");
    if (meta.length > 80) return fail(at + "의 세부 정보를 80자 이내로 줄여 주세요.");
    if (description.length > 400) return fail(at + "의 설명을 400자 이내로 줄여 주세요.");
    rows.push({ title, meta, description });
    if (rows.length > available)
      return fail("항목은 총 6개까지 만들 수 있어요. 지금은 " + available + "개까지 더 넣을 수 있어요.");
  }
  return { rows, error: !rows.length && text.trim() ? "제목 줄 아래에 항목을 추가해 주세요." : "" };
}
