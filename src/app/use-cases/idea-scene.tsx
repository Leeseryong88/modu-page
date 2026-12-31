import { CalendarDays } from "lucide-react";
import { designExample } from "@/lib/starter";
import { workshop } from "./photo-example";
import { PhotoPreview } from "./photo-preview";
import styles from "./ideas.module.css";

function PrintedCard({ code }: { code: string }) {
  return (
    <span className={styles.card} data-printed-card>
      <span className={styles.studio}>
        <svg
          viewBox="0 0 56 49"
          width="56"
          height="49"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <path d="M3 46V17L28 3l25 14v29H3Zm8 0V21L28 11l17 10v25m-26 0V25l9-5 9 5v21M28 3v43" />
        </svg>
        <span>온결인테리어</span>
        <small aria-hidden="true">ONGYEOL INTERIOR</small>
      </span>
      <span className={styles.qr}>
        <img src={code} alt="" width={296} height={296} />
        <span>시공 사례 보기</span>
      </span>
    </span>
  );
}

function WorkshopCard() {
  return (
    <span
      className={styles.invitation}
      role="img"
      aria-label={`토요일 오후 2시 ${workshop.title}, ${workshop.availability}`}
    >
      <span className={styles.when}>
        <CalendarDays size={18} aria-hidden /> 토요일 오후 2시
      </span>
      <strong>{workshop.title}</strong>
      <span className={styles.seats}>{workshop.availability}</span>
    </span>
  );
}

const photos = {
  photographer: {
    file: "use-cases/portrait-session",
    alt: "스튜디오에서 고객의 프로필 사진을 찍는 사진작가",
  },
  interior: { file: "craft-materials", alt: "인테리어 명함 옆에 놓인 도면과 마감재 견본" },
  workshop: { file: "use-cases/workshop", alt: "햇빛이 드는 공방에서 함께 종이 작품을 만드는 사람들" },
  portfolio: {
    file: "use-cases/designer-desk",
    alt: "브랜드 패키지와 책 디자인이 나란히 담긴 노트북 속 포트폴리오",
  },
};

export function IdeaScene({ slug, code }: { slug: keyof typeof photos; code: string }) {
  const { file, alt } = photos[slug];
  const example = designExample(slug);
  if (!example) throw new Error("Unknown use case example: " + slug);
  return (
    <PhotoPreview example={example}>
      <img
        src={`/images/${file}.webp`}
        alt={alt}
        width={slug === "photographer" ? 1774 : 1440}
        height={slug === "photographer" ? 887 : 960}
        className={styles.backdrop}
        loading="lazy"
      />
      {slug === "interior" && <PrintedCard code={code} />}
      {slug === "workshop" && <WorkshopCard />}
    </PhotoPreview>
  );
}
