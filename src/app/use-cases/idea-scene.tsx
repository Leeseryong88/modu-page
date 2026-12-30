import Link from "next/link";
import { CalendarDays } from "lucide-react";
import type { SiteIdea } from "@/lib/site-ideas";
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
    <div className={styles.invitation} aria-label="공방 수업 예약 안내 예시">
      <div className={styles.when}>
        <CalendarDays size={18} aria-hidden /> 토요일 오후 2시
      </div>
      <strong>종이 콜라주 클래스</strong>
      <p>주말의 작업실 · 정원 6명</p>
      <div className={styles.spaces} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <span>예약 가능 · 2명 남음</span>
    </div>
  );
}

function PortfolioCard() {
  return (
    <div className={styles.folio}>
      <div>
        <strong>Portfolio</strong>
        <small>김하늘 &nbsp; / &nbsp; 브랜드 디자이너</small>
      </div>
      <div className={styles.prints}>
        <img
          src="/images/examples-expanded/portfolio-brand.webp"
          alt="브랜드 디자인 작업"
          width="480"
          height="320"
        />
        <img
          src="/images/examples-expanded/portfolio-book.webp"
          alt="책 표지 디자인 작업"
          width="480"
          height="320"
        />
      </div>
    </div>
  );
}

export function IdeaScene({ idea, code }: { idea: SiteIdea; code: string }) {
  return (
    <div className={styles.scene} data-case={idea.slug}>
      <img
        src={`/images/${idea.image}.webp`}
        alt={idea.alt}
        width="1440"
        height="960"
        fetchPriority="high"
        className={styles.backdrop}
      />
      {idea.slug === "interior" && <PrintedCard code={code} />}
      {idea.slug === "workshop" && <WorkshopCard />}
      {idea.slug === "portfolio" && <PortfolioCard />}
    </div>
  );
}
