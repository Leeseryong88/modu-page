import { IdeaScene } from "./idea-scene";
import styles from "./ideas.module.css";

const stories = [
  {
    slug: "interior",
    label: "명함 QR",
    title: ["명함 한 장이", "견적 문의로 이어져요."],
    description: "명함을 받은 고객이 QR 코드로 시공 전후 사진을 보고 바로 상담을 요청할 수 있어요.",
  },
  {
    slug: "workshop",
    label: "공방 예약",
    title: ["수업 소개부터", "예약까지 한곳에서."],
    description: "손님은 빈자리를 보고 원하는 수업을 신청하고, 나는 날짜별 예약을 한눈에 관리해요.",
  },
  {
    slug: "portfolio",
    label: "이력서 · 포트폴리오",
    title: ["이력서에 다 못 담은", "내 작업을 보여주세요."],
    description: "채용 담당자가 링크 하나로 완성작과 작업 과정, 내가 맡은 역할까지 살펴볼 수 있어요.",
  },
] as const;

export function SiteIdeas({ code }: { code: string }) {
  return (
    <main className={styles.main} id="main">
      <section className={styles.hero} data-case="photographer" aria-labelledby="photographer">
        <img
          className={styles.portrait}
          src="/images/use-cases/portrait-session.webp"
          width="1774"
          height="887"
          alt="햇살이 드는 스튜디오에서 미소 짓는 고객의 프로필 사진을 찍는 사진작가"
          fetchPriority="high"
        />
        <div className={styles.lead}>
          <h1 id="photographer">
            내 일을 알리고,
            <br />새 고객을 만나세요<span>.</span>
          </h1>
          <p>
            SNS에서 내 사진을 본 고객이 홈페이지에서 더 많은 작품을 둘러보고 바로 촬영을 문의할 수 있어요.
          </p>
        </div>
      </section>
      <div className={styles.stories}>
        {stories.map(({ slug, label, title, description }) => (
          <section key={slug} className={styles.story} data-case={slug} aria-labelledby={slug}>
            <IdeaScene slug={slug} code={code} />
            <div className={styles.copy}>
              <span className={styles.label}>{label}</span>
              <h2 id={slug}>
                {title[0]}
                <br />
                {title[1]}
              </h2>
              <p>{description}</p>
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
