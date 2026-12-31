import { IdeaScene } from "./idea-scene";
import styles from "./ideas.module.css";

const stories = [
  {
    slug: "photographer",
    title: "SNS 프로필에서 촬영 문의로",
    description: "프로필 링크로 들어온 고객이 더 많은 작품을 둘러보고 바로 촬영을 문의할 수 있어요.",
  },
  {
    slug: "interior",
    title: "명함 한 장으로 시공 사례 소개하기",
    description: "고객이 명함의 QR 코드를 찍어 시공 전후 사진을 살펴보고 견적을 요청할 수 있어요.",
  },
  {
    slug: "workshop",
    title: "공방 수업 안내부터 예약까지",
    description: "손님은 남은 자리를 확인하고 원하는 수업을 신청해요. 공방에서는 날짜별로 예약을 한눈에 관리할 수 있어요.",
  },
  {
    slug: "portfolio",
    title: "이력서에 포트폴리오 연결하기",
    description: "이력서에 링크 하나를 더해 보세요. 채용 담당자가 완성작과 작업 과정, 내가 맡은 역할까지 살펴볼 수 있어요.",
  },
] as const;

export function SiteIdeas({ code }: { code: string }) {
  return (
    <section id="use-cases" className={styles.main} aria-labelledby="ideas-title">
      <span className={styles.label}>활용 사례</span>
      <h2 id="ideas-title">나를 알리고 새로운 고객을 만나세요</h2>
      <div className={styles.stories}>
        {stories.map(({ slug, title, description }) => (
          <section key={slug} className={styles.story} data-case={slug} aria-labelledby={slug}>
            <IdeaScene slug={slug} code={code} />
            <h3 id={slug}>{title}</h3>
            <p>{description}</p>
          </section>
        ))}
      </div>
    </section>
  );
}
