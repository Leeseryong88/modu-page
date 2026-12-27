import Link from "next/link";
import { SiteHeader } from "./site-header";
import { CompanyFooter } from "./company-footer";
import { AuthProvider } from "./auth-provider";
import { Check, ArrowUpRight } from "lucide-react";
import { PRICE } from "@/lib/subscription";
import "@/app/management.css";
import "@fontsource-variable/noto-sans-kr";
import "./plans.css";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <SiteHeader />
      <main id="main" className="mp-plan">
        {children}
      </main>
      <CompanyFooter />
    </AuthProvider>
  );
}
export function Pricing() {
  const sandbox = process.env.MODU_TOSS_MODE === "test";
  const monthly = PRICE.toLocaleString("ko-KR") + "원";
  return (
    <Shell>
      <header className="mp-lead">
        <span className="mp-kicker">요금제</span>
        <h1>
          제작은 언제나 무료,
          <br />첫 공개도 한 달간 무료예요.
        </h1>
        <p>카드 없이 만들고 저장하세요. 무료 한 달은 처음 공개한 날부터 계산해요.</p>
      </header>
      <section className="mp-price" aria-label="요금 비교">
        <article>
          <h2>무료 제작</h2>
          <div className="mp-offer">
            <b>0원</b>
            <small>기간 제한 없이 만들고 저장하세요.</small>
          </div>
          <ul>
            {["모든 디자인과 섹션 편집", "사진 등록과 초안 저장", "PC·태블릿·휴대전화 미리보기"].map((t) => (
              <li key={t}>
                <Check />
                {t}
              </li>
            ))}
          </ul>
          <Link className="mp-primary" href="/dashboard/editor">
            무료로 만들기 <ArrowUpRight />
          </Link>
        </article>
        <article>
          <h2>전체 기능</h2>
          <div className="mp-offer">
            <s aria-label={`월 이용료 ${monthly}`}>{monthly}</s>
            <b>0원</b>
            <strong>(첫 달 무료)</strong>
            <small>유료 전환 시 월 {monthly} · 부가세 포함</small>
          </div>
          <ul>
            {[
              "무료 제작의 모든 기능",
              "홈페이지 1개 공개 · 링크와 QR 공유",
              "문의함, 일정 관리, 방문 통계",
            ].map((t) => (
              <li key={t}>
                <Check />
                {t}
              </li>
            ))}
          </ul>
          <Link
            className="mp-primary"
            href={sandbox ? "/dashboard/subscription/checkout" : "/dashboard/editor?step=5"}
          >
            {sandbox ? "구독 및 결제 확인하기" : "첫 공개 준비하기"} <ArrowUpRight />
          </Link>
        </article>
      </section>
      <aside className="mp-info">
        <strong>
          {sandbox
            ? "지금은 테스트 모드예요. 실제 요금은 청구되지 않아요."
            : "지금은 한 달이 지나도 자동 결제되지 않아요."}
        </strong>
        {sandbox && (
          <p>
            토스페이먼츠에서 테스트 카드를 등록하고 첫 공개를 완료하면 한 달 뒤 19,800원 테스트 승인을 한 번
            요청해요. 카드 없이 무료 기간만 이용할 수도 있어요.
          </p>
        )}
        <p>무료 기간이 끝나면 홈페이지는 비공개로 바뀌고 작성한 글과 사진은 그대로 남아요.</p>
        {sandbox&&<Link href="/dashboard/subscription/checkout?preview=1" style={{display:"inline-flex",alignItems:"center",minHeight:44,fontWeight:650,textDecoration:"underline",textUnderlineOffset:4}}>한 달 뒤 19,800원 결제 미리 체험하기</Link>}
      </aside>
      <section className="mp-copy">
        <h2>언제부터 요금을 내나요?</h2>
        <p>
          정식 결제 도입 후 첫 구독은 한 달간 0원입니다. 결제수단을 등록하고 유료 전환에 별도로 동의한
          경우에만 한 달이 지난 시점부터 매월 {monthly}이 자동 결제됩니다. 무료 혜택은 계정당 한 번입니다.
        </p>
        <h2>해지하면 홈페이지는 어떻게 되나요?</h2>
        <p>
          무료 기간에 해지하면 즉시 비공개가 됩니다. 유료 기간에 해지하면 다음 결제만 취소되며 이미 결제한
          기간까지 공개됩니다. 어느 쪽도 초안을 삭제하지 않습니다.
        </p>
        <Link href="/dashboard/subscription">내 구독 관리</Link> ·{" "}
        <Link href="/service/refunds">해지·환불 규정</Link>
      </section>
    </Shell>
  );
}
const policies = {
  terms: {
    title: "이용약관",
    sections: [
      [
        "서비스와 회원 가입",
        "모두컴퍼니는 모두페이지를 통해 홈페이지 제작·호스팅과 문의·일정 관리 기능을 제공합니다. 만 14세 이상인 분이 본인의 Google 계정으로 로그인하고 필수 약관에 동의하면 회원 서비스를 이용할 수 있습니다. 미성년자가 법정대리인 동의 없이 체결한 유료 계약은 법령에 따라 본인이나 법정대리인이 취소할 수 있습니다.",
      ],
      [
        "제작과 공개",
        "작성·저장·미리보기는 무료입니다. 계정당 홈페이지 한 개를 관리하며, 공개에는 유효한 구독 또는 별도로 부여된 이용권이 필요합니다. 기존에 공개된 홈페이지는 비공개로 전환하기 전까지 현재 주소에서 공개와 업데이트를 유지합니다. 초안은 자동으로 공개되지 않습니다.",
      ],
      [
        "첫 한 달과 월 구독",
        "첫 무료 구독은 공개에 성공한 시점부터 계정당 한 번입니다. 결제 연결 전에는 자동 청구가 없으며 무료 기간 종료 시 비공개로 전환됩니다. 결제 연결 후에는 결제수단 등록과 별도 유료 전환 동의를 완료하고 구독을 유지한 경우에만 첫 달 종료일부터 월 19,800원(부가세 포함)을 자동 결제합니다. 월 단위는 한국 시간 기준 같은 일시이며 해당 일이 없으면 말일입니다. 결제가 확인되지 않으면 다음 기간의 공개가 중단됩니다. 과거 이용료를 소급 청구하지 않습니다.",
      ],
      [
        "해지와 탈퇴",
        "구독 관리에서 해지하고 환불 규정에 따라 환불을 신청할 수 있습니다. 단순 비공개나 홈페이지 삭제는 결제 해지가 아닙니다. 회원 탈퇴는 고객센터로 요청하면 본인 확인 후 정기결제를 중단하고 처리합니다. 탈퇴 전 필요한 자료는 내보내기로 보관하세요.",
      ],
      [
        "게시물과 이용 제한",
        "작성자가 등록한 글과 사진의 권리는 작성자 또는 정당한 권리자에게 있습니다. 서비스 제공에 필요한 저장, 크기 조정, 공개 전송만 허용받습니다. 회원은 게시 권한과 방문자 개인정보 처리 근거를 확보해야 합니다. 사칭·불법 게시물·권리 침해·스팸은 금지하며 피해 방지를 위해 필요한 범위에서 공개를 제한할 수 있습니다. 사유를 안내하며 이의 신청은 고객센터에서 받습니다.",
      ],
      [
        "변경, 장애 및 분쟁",
        "중요한 변경은 시행 전에 서비스에 알리고 불리한 변경은 30일 전에 개별 안내합니다. 법령상 동의가 필요한 사항은 별도로 확인합니다. 점검·장애는 사전에 또는 긴급 조치 후 지체 없이 안내하고, 회사 책임으로 발생한 손해는 관계 법령에 따라 배상합니다. 대한민국 법령을 적용하며 관할은 민사소송법 등 관계 법령에 따릅니다.",
      ],
    ],
  },
  refunds: {
    title: "해지·환불 규정",
    sections: [
      [
        "무료 구독 중 해지",
        "구독 관리에서 언제든 해지할 수 있습니다. 해지 즉시 공개 링크가 비활성화되며 결제나 위약금은 없습니다. 단순 비공개와 달리 무료 이용권은 종료되고 다시 지급되지 않습니다. 저장한 초안과 기존 주소는 유지됩니다.",
      ],
      [
        "유료 구독 중 해지",
        "다음 결제 시점 전에 해지하면 다음 자동결제가 취소됩니다. 이미 결제한 기간의 종료 시점까지 공개·수정할 수 있고 이후 비공개가 됩니다. 해지만으로 이미 결제한 금액이 환불되지는 않습니다. 환불은 별도로 신청할 수 있습니다.",
      ],
      [
        "결제 후 7일 이내 전액 환불",
        "각 월 결제 시점부터 7일 이내에 환불을 요청하면 공개 여부와 관계없이 해당 회차 결제액을 전액 환불합니다. 청약철회에 관해 법률이 더 긴 기간이나 유리한 조건을 보장하면 그 기준이 우선합니다.",
      ],
      [
        "7일 이후 남은 기간 환불",
        "해당 결제 기간 중에는 위약금 없이 실제 결제액에 신청 시점부터 남은 시간의 비율을 곱해 원 미만을 올림합니다. 예를 들어 30일 중 정확히 10일을 이용하고 신청하면 13,200원을 돌려드립니다. 신청 즉시 다음 결제를 중단하고 환불 승인 시 공개를 종료합니다. 처리 지연으로 환불액을 줄이지 않습니다.",
      ],
      [
        "오결제, 장애 및 법정 권리",
        "중복·오류 청구는 잘못 청구된 금액 전액을 반환합니다. 회사 귀책으로 이용하지 못한 기간은 환급 또는 협의한 연장으로 보상합니다. 표시·광고나 계약과 다르게 제공된 경우 공급일부터 3개월 이내 또는 그 사실을 안 날이나 알 수 있었던 날부터 30일 이내에 법령에 따라 청약철회가 가능합니다. 법정 청약철회·손해배상 권리를 제한하지 않습니다.",
      ],
      [
        "신청과 지급",
        "구독 관리 또는 아래 고객센터에 가입 이메일과 결제일, 요청 내용을 알려 주세요. 카드번호나 비밀번호는 보내지 마세요. 법정 청약철회는 의사표시만으로 신청할 수 있습니다. 용역 청약철회일부터 3영업일 이내에 환급하고 카드 결제는 지체 없이 승인 취소를 요청합니다. 그 밖의 자체 환불도 접수 후 3영업일 내 처리를 원칙으로 합니다. 카드사 반영 시점은 다를 수 있으며 법정 지연배상금이 적용될 수 있습니다. 처리 결과에 이의가 있으면 고객센터나 1372 소비자상담센터에 문의할 수 있습니다.",
      ],
    ],
  },
  privacy: {
    title: "개인정보 처리방침",
    sections: [
      [
        "회원 가입과 관리",
        "모두컴퍼니는 로그인·회원 식별·동의 확인·고객 지원을 위해 Google 계정 식별자, 이메일, 제공되는 이름과 프로필 사진, 동의 항목·버전·시각을 처리합니다. 로그인 인증 과정에서 Google과 Firebase가 인증 정보를 처리하며 회원 기능은 만 14세 이상에게 제공합니다. 필수 수집에 동의하지 않으면 가입이 제한되며 예시 열람은 가능합니다.",
      ],
      [
        "홈페이지와 방문자 정보",
        "회원이 등록한 글·사진·연락처·일정과 저장 이력은 편집, 복원, 홈페이지 제공에 사용합니다. 공개한 내용은 누구나 볼 수 있습니다. 방문자 문의의 이름·연락처·내용은 해당 홈페이지 운영자에게 전달되며 문의 양식에 별도 안내합니다. 방문 통계를 켜면 방문·메뉴·전화 버튼 이용 횟수를 집계합니다.",
      ],
      [
        "구독과 고객 지원",
        "구독과 공개 권한 관리, 민원 처리를 위해 시작·종료·해지 시각, 처리 이력 및 고객이 보낸 상담 내용을 사용합니다. 테스트 결제수단은 토스페이먼츠 등록창에서 처리합니다. 모두페이지는 카드번호나 결제 비밀번호를 직접 받지 않으며, 테스트 고객 식별자와 결제수단 연결 정보, 주문번호 및 처리 결과를 관리합니다. 등록을 해제하면 연결 정보를 삭제합니다.",
      ],
      [
        "보유 기간 및 파기",
        "회원 정보는 탈퇴 시까지, 콘텐츠는 삭제 또는 탈퇴 시까지 보유합니다. 목적을 달성한 개인정보는 지체 없이 복구하기 어려운 방식으로 파기합니다. 전자상거래법 등에서 보존을 요구하는 거래 기록은 별도 보관합니다. 계약·청약철회 및 대금 결제·공급 기록은 5년, 소비자 불만·분쟁 처리는 3년, 표시·광고 기록은 6개월입니다.",
      ],
      [
        "처리 위탁과 보호",
        "서비스 제공에 Google Firebase(인증·데이터베이스·사진 보관), Vercel(웹 호스팅·접속 분석)을 사용합니다. 법적 근거나 별도 동의 없이 제3자의 독립적인 목적으로 개인정보를 제공하지 않습니다. 전송 구간 보호와 권한별 접근 통제를 적용합니다. 로그인 유지에 인증 쿠키와 브라우저 저장소를 이용하며 브라우저 설정에서 삭제·차단하면 로그인이 제한될 수 있습니다.",
      ],
      [
        "국외 처리와 거부 방법",
        "로그인 시 인증에 필요한 계정 식별자, 이메일, 프로필 정보, IP 및 기기 정보는 암호화된 통신으로 Google LLC의 미국 Firebase Authentication에 전송됩니다. 인증 정보는 계정 삭제 요청 후 백업을 포함해 최대 180일 내 삭제되며 인증용 IP 기록은 수 주 보관됩니다. 서비스의 Firestore 문서 저장 위치는 한국 서울입니다.",
      ],
      [
        "웹 서비스 제공",
        "접속 시 호스팅과 보안, 콘텐츠 전달에 필요한 요청 정보(IP, 브라우저 정보, 요청 주소와 전송한 콘텐츠)는 암호화 통신으로 Vercel Inc.의 미국 등 서비스 인프라에서 처리될 수 있습니다. 서비스 제공에 필요한 기간 동안 처리하며 법령 및 보안상 필요한 보관은 예외입니다. 로그인을 진행하지 않거나 고객센터에 처리 중단을 요청할 수 있으며 해당 서비스 이용이 제한될 수 있습니다. Vercel 문의는 privacy@vercel.com으로 할 수 있습니다.",
      ],
      [
        "권리 행사 및 문의",
        "회원은 정보 열람·정정·삭제·처리 정지·동의 철회와 탈퇴를 아래 모두컴퍼니 개인정보 담당 창구로 요청할 수 있습니다. 대리인 요청도 본인 및 대리권 확인 후 처리합니다. 개인정보 침해 상담은 118로 요청할 수 있습니다. 변경 사항은 시행 전 서비스에서 안내합니다.",
      ],
    ],
  },
};
export function PolicyPage({ kind }: { kind: keyof typeof policies }) {
  const page = policies[kind];
  return (
    <Shell>
      <article className="mp-copy mp-policy">
        <span className="mp-kicker">모두페이지 · 2026년 12월 27일 시행</span>
        <h1>{page.title}</h1>
        {page.sections.map(([title, text], i) => (
          <section key={title}>
            <h2>
              {i + 1}. {title}
            </h2>
            <p>{text}</p>
          </section>
        ))}
        {kind === "privacy" && (
          <p>
            <a href="https://firebase.google.com/support/privacy">Firebase 처리 기준</a> ·{" "}
            <a href="https://firebase.google.com/support">Google Firebase 문의</a> ·{" "}
            <a href="https://vercel.com/legal/privacy-notice">Vercel 처리 기준</a>
          </p>
        )}
        <aside className="mp-info">
          모두컴퍼니 고객센터
          <br />
          <a href="mailto:airiska2025@gmail.com">airiska2025@gmail.com</a> ·{" "}
          <a href="tel:07045716016">070-4571-6016</a>
        </aside>
        <Link href="/dashboard/subscription">내 구독 관리</Link> · <Link href="/service/pricing">요금제</Link>
      </article>
    </Shell>
  );
}
