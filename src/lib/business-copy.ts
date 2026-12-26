import type { SiteContent } from "./schema";

export function isBusiness(industry: SiteContent["industry"]) {
  return ["카페", "꽃집", "음식점", "미용·네일", "펜션·숙박", "공방", "기업", "이사·운송", "인테리어", "도배·장판", "설비", "청소"].includes(industry);
}

export function businessCopy(industry: SiteContent["industry"]) {
  if (industry === "이력서·포트폴리오") return {
    services: "경험과 역량", servicesTitle: "이런 일을 할 수 있어요", projects: "선택한 작업", about: "저를 소개합니다",
    contactTitle: "함께할 다음 이야기를\n기다립니다.", contactIntro: "채용 제안이나 협업에 대해 이야기하고 싶다면 아래에 메시지를 남겨주세요.", region: "활동 지역",
  };
  if (industry === "프리랜서·창작자") return {
    services: "함께할 작업", servicesTitle: "함께 만들 수 있는 것들", projects: "작업 모음", about: "작업하는 사람",
    contactTitle: "떠오른 아이디어가 있다면,\n함께 이야기해요.", contactIntro: "원하는 작업의 방향과 일정을 알려주세요. 확인 후 연락드릴게요.", region: "활동 지역",
  };
  if (industry === "전문가·상담") return {
    services: "상담 분야", servicesTitle: "어떤 도움이 필요하신가요?", projects: "공간과 이야기", about: "전문가 소개",
    contactTitle: "첫 상담의 시작,\n편하게 이야기해주세요.", contactIntro: "관심 있는 상담 분야와 연락 가능한 시간을 남겨주세요. 민감한 개인정보나 상세 자료는 첫 문의에 넣지 않으셔도 됩니다.", region: "상담 지역",
  };
  if (industry === "클래스·교육") return {
    services: "클래스 안내", servicesTitle: "새롭게 배워보는 즐거움", projects: "함께 만드는 순간", about: "클래스 소개",
    contactTitle: "새로운 취미의 시작,\n함께해볼까요?", contactIntro: "관심 있는 수업과 인원, 희망 날짜를 남겨주세요. 일정과 참여 방법은 상담 후 안내해드려요.", region: "진행 지역",
  };
  if (industry === "모임·커뮤니티" || industry === "행사·프로젝트") return {
    services: "활동 안내", servicesTitle: "함께하는 즐거움", projects: "활동 기록", about: "우리의 이야기",
    contactTitle: "같은 관심사로,\n함께 만나요.", contactIntro: "참여 방법이 궁금하거나 함께하고 싶은 일이 있다면 메시지를 남겨주세요.", region: "활동 지역",
  };
  if (industry === "음식점") return {
    services: "메뉴", servicesTitle: "대표 메뉴", projects: "매장과 음식", about: "가게 소개",
    contactTitle: "방문 안내", contactIntro: "방문이나 예약에 관해 궁금한 점을 남겨주세요.", region: "매장 지역",
  };
  if (industry === "미용·네일") return {
    services: "시술과 가격", servicesTitle: "시술 안내", projects: "스타일 사진", about: "매장 소개",
    contactTitle: "예약 문의", contactIntro: "원하시는 시술과 날짜를 남겨주세요.", region: "매장 지역",
  };
  if (industry === "펜션·숙박") return {
    services: "객실과 요금", servicesTitle: "객실 안내", projects: "숙소 사진", about: "공간 소개",
    contactTitle: "숙박 문의", contactIntro: "머무르실 날짜와 인원, 궁금한 점을 남겨주세요.", region: "숙소 지역",
  };
  if (industry === "공방") return {
    services: "수업과 주문", servicesTitle: "수업과 주문 안내", projects: "작품", about: "공방 소개",
    contactTitle: "공방에 문의하기", contactIntro: "관심 있는 수업이나 작품에 대해 알려주세요.", region: "공방 지역",
  };
  if (industry === "사진작가") return {
    services: "촬영 안내", servicesTitle: "촬영 상품", projects: "사진 작업", about: "작가 소개",
    contactTitle: "촬영 문의", contactIntro: "어떤 순간을 사진으로 남기고 싶은지 알려주세요.", region: "촬영 지역",
  };
  if (industry === "기업") return {
    services: "사업 분야", servicesTitle: "주요 사업", projects: "주요 실적", about: "회사 소개",
    contactTitle: "사업 문의", contactIntro: "협업이나 서비스에 관한 문의를 남겨주세요.", region: "소재지",
  };
  if (industry === "카페") return {
    services: "메뉴", servicesTitle: "커피와 함께하는 시간", projects: "메뉴와 공간", about: "카페 소개",
    contactTitle: "방문 전 궁금한 점을\n편하게 물어보세요.", contactIntro: "메뉴와 영업시간, 단체 방문이 궁금하다면 문의를 남기거나 전화해주세요.", region: "매장 지역",
  };
  if (industry === "꽃집") return {
    services: "꽃과 서비스", servicesTitle: "마음을 전하는 꽃", projects: "꽃과 공간", about: "꽃집 소개",
    contactTitle: "소중한 날의 꽃을\n함께 준비해요.", contactIntro: "원하시는 꽃과 날짜, 예산을 알려주시면 상담에 도움이 됩니다.", region: "매장 지역",
  };
  if (industry === "이사·운송") return {
    services: "이사 서비스", servicesTitle: "이런 이사를 도와드려요", projects: "이사 현장", about: "업체 소개",
    contactTitle: "이사 견적을\n편하게 문의하세요.", contactIntro: "이사 날짜와 출발·도착 지역, 짐의 양을 알려주세요. 아래 양식으로 문의를 남기거나 전화로 상담할 수 있어요.", region: "활동 지역",
  };
  if (industry === "인테리어") return {
    services: "시공 서비스", servicesTitle: "이런 공간을 만듭니다", projects: "시공 사례", about: "업체 소개",
    contactTitle: "새롭게 바꾸고 싶은 공간,\n편하게 문의하세요.", contactIntro: "원하시는 작업과 지역을 알려주시면 상담에 도움이 됩니다.", region: "활동 지역",
  };
  return {
    services: "활동과 서비스", servicesTitle: "이런 일을 하고 있어요", projects: "사진과 이야기", about: "소개",
    contactTitle: "궁금한 점을\n편하게 이야기해주세요.", contactIntro: "관심 있는 활동이나 궁금한 점을 아래에 남겨주세요.", region: "활동 지역",
  };
}

// Avoid inviting a visitor to use a channel the owner hasn't set up.
export function contactCopy(c: SiteContent) {
  const copy = businessCopy(c.industry);
  if (!c.designVersion) return copy;
  if (c.inquiryEnabled === false) {
    return {
      contactTitle: c.phone || c.kakao ? "연락하기" : "이용 안내",
      contactIntro: c.phone && c.kakao ? "전화 또는 카카오톡으로 문의해 주세요."
        : c.phone ? "전화로 문의해 주세요." : c.kakao ? "카카오톡으로 문의해 주세요." : "",
    };
  }
  if (!c.phone && c.industry === "카페") {
    return { ...copy, contactIntro: "메뉴와 영업시간, 단체 방문이 궁금하다면 문의를 남겨주세요." };
  }
  if (!c.phone && c.industry === "이사·운송") {
    return { ...copy, contactIntro: "이사 날짜와 출발·도착 지역, 짐의 양을 알려주시면 상담에 도움이 됩니다." };
  }
  return copy;
}
