import type { BusinessExample } from "@/lib/examples";
import { dayInKorea } from "@/lib/schedule-dates";

const id = "00000000-0000-4000-8000-000000000701";
const capacity = 6;
const reserved = 4;
export const workshop = {
  title: "종이 콜라주 클래스",
  availability: `예약 가능 · ${capacity - reserved}명 남음`,
  seats: { [id]: reserved },
};

// This class exists only inside the read-only preview. Choose the next
// Saturday when the photo is opened so a cached page never shows a past slot.
export function photoExample(example: BusinessExample): BusinessExample {
  if (example.slug === "portfolio") return { ...example, category: "포트폴리오" };
  if (example.slug !== "workshop") return example;
  const date = new Date(dayInKorea() + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + (6 - date.getUTCDay() || 7));
  return {
    ...example,
    category: "공방",
    content: {
      ...example.content,
      hours: "토요일 오후 2시 · 수업별 남은 자리는 일정에서 확인하세요.",
      schedulePurpose: "booking",
      schedule: [
        {
          id,
          title: workshop.title,
          date: date.toISOString().slice(0, 10),
          until: "",
          start: "14:00",
          end: "15:30",
          place: example.content.name,
          detail: "수업에 필요한 종이와 도구는 공방에서 준비해요.",
          url: "",
          status: "open",
          bookingCapacity: capacity,
        },
      ],
    },
  };
}
