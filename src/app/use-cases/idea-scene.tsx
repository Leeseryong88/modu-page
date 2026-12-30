import Link from "next/link";
import { CalendarDays } from "lucide-react";
import styles from "./ideas.module.css";

function PrintedCard({ code }: { code: string }) {
  return (
    <Link href="/examples/interior" prefetch={false} className={styles.card}>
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
        <span className="sr-only">명함 QR 코드로 연결되는 홈페이지 예시</span>
      </span>
    </Link>
  );
}

function WorkshopCard() {
  return (
    <div
      className={styles.invitation}
      role="img"
      aria-label="토요일 오후 2시 종이 콜라주 클래스, 6명 중 2명 예약 가능"
    >
      <span className={styles.when}>
        <CalendarDays size={18} aria-hidden /> 토요일 오후 2시
      </span>
      <strong>종이 콜라주 클래스</strong>
      <span className={styles.seats}>예약 가능 · 2명 남음</span>
    </div>
  );
}

const photos = {
  interior: { file: "craft-materials", alt: "인테리어 명함 옆에 놓인 도면과 마감재 견본" },
  workshop: { file: "use-cases/workshop", alt: "햇빛이 드는 공방에서 함께 종이 작품을 만드는 사람들" },
  portfolio: {
    file: "use-cases/designer-desk",
    alt: "브랜드 패키지와 책 디자인이 나란히 담긴 노트북 속 포트폴리오",
  },
};

export function IdeaScene({ slug, code }: { slug: keyof typeof photos; code: string }) {
  const { file, alt } = photos[slug];
  return (
    <div className={styles.scene}>
      <img
        src={`/images/${file}.webp`}
        alt={alt}
        width="1440"
        height="960"
        className={styles.backdrop}
        loading="lazy"
      />
      {slug === "interior" && <PrintedCard code={code} />}
      {slug === "workshop" && <WorkshopCard />}
    </div>
  );
}
