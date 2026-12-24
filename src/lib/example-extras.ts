import type { SiteContent } from "./schema";

type Extras = Pick<SiteContent, "actions" | "highlights" | "reviews" | "faq" | "reviewLayout" | "serviceLayout" | "typography">;

// All names, testimonials and sessions in these demos are fictional.
export const extras = {
  chef: {
    actions: [{label:"다이닝 문의",target:"contact"},{label:"프로그램 보기",target:"services"}],
    highlights: [{value:"4–8인",label:"프라이빗 다이닝"},{value:"5코스",label:"제철 저녁 메뉴"},{value:"서울",label:"활동 지역"}],
    serviceLayout:"rows", reviewLayout:"spotlight", typography:"serif",
    reviews: [
      {author:"윤지",role:"가족 기념일 디너",quote:"어머니가 좋아하시는 봄나물을 코스마다 다르게 담아주셨어요. 마지막 접시까지 온 가족이 식재료 이야기를 나눴습니다."},
      {author:"준호",role:"메뉴 개발 협업",quote:"주방에서 직접 따라 해볼 수 있도록 손질 순서와 소스의 농도까지 기록해 주셔서 첫 서비스 준비가 수월했어요."},
      {author:"예은",role:"토요일 쿠킹 클래스",quote:"아침 시장에서 함께 고른 채소로 전채를 만들었어요. 집에서 같은 요리를 할 때마다 그날의 시장이 떠오릅니다."},
    ],
    faq: [
      {question:"메뉴는 언제 정해지나요?",answer:"희망 날짜와 인원, 선호하는 식재료를 알려주세요. 시장에 나오는 제철 재료를 확인해 행사 일주일 전까지 코스 구성을 보내드립니다."},
      {question:"알레르기나 식단 제한이 있으면 어떻게 하나요?",answer:"예약 전 상담에서 피해야 하는 재료를 알려주세요. 조리 환경과 대체 재료를 확인한 뒤 진행 가능 여부를 안내합니다."},
      {question:"원하는 공간에서도 진행할 수 있나요?",answer:"서울 내 공간이라면 주방과 테이블 사진을 보내주세요. 조리 설비와 이동 동선을 확인하고 필요한 장비를 함께 정합니다."},
    ],
  },
  diver: {
    actions: [{label:"강습 일정",target:"schedule"},{label:"수중 사진",target:"projects"}],
    highlights: [{value:"제주",label:"주요 다이빙 포인트"},{value:"4인",label:"입문반 최대 인원"},{value:"3시간",label:"입문 수업"}],
    reviewLayout:"cards", serviceLayout:"cards",
    reviews: [
      {author:"서진",role:"프리다이빙 입문",quote:"낯선 장비를 하나씩 써 보고 궁금한 점을 충분히 물어볼 시간이 있었어요."},
      {author:"지호",role:"제주 투어",quote:"바람이 바뀌어 다른 해안에 갔는데, 그날 바다에 맞춰 장소를 고른 이유를 듣는 것도 즐거웠어요."},
      {author:"은재",role:"수중 프로필 촬영",quote:"촬영 전 함께 골랐던 푸른 색감 그대로였어요. 빛이 물결을 따라 흐르는 순간이 특히 마음에 듭니다."},
    ],
    faq: [
      {question:"처음이라면 어떤 수업을 선택하나요?",answer:"입문 과정을 선택하고 신청할 때 물에 익숙한 정도를 적어주세요. 수업 전에 진행 순서와 준비물을 알려드립니다."},
      {question:"장비가 없어도 신청할 수 있나요?",answer:"예약 시 발 사이즈와 키를 남겨주시면 대여 가능한 장비와 비용을 안내합니다. 개인 장비를 가져오셔도 됩니다."},
      {question:"기상 상황에 따라 일정이 달라지나요?",answer:"바다 수업은 전날 날씨와 해황을 확인해 집결 장소를 알려드립니다. 진행이 어려울 때는 일정을 다시 조율합니다."},
    ],
  },
  director: {
    actions: [{label:"작업 보기",target:"projects"},{label:"프로젝트 제안",target:"contact"}],
    highlights: [{value:"Strategy",label:"브랜드 전략"},{value:"Identity",label:"시각 아이덴티티"},{value:"Direction",label:"아트 디렉션"}],
    serviceLayout:"rows", reviewLayout:"spotlight",
    reviews: [
      {author:"한결",role:"라이프스타일 브랜드 대표",quote:"첫 워크숍에서 팀이 자주 쓰는 단어를 모아 하나의 문장으로 만들었어요. 지금도 새 제품을 기획할 때 그 문장부터 꺼내 봅니다."},
      {author:"가람",role:"독립 출판사 편집자",quote:"종이의 질감과 여백에 따라 읽는 속도가 달라지는 걸 여러 견본으로 보여주셔서 함께 결정하기 좋았습니다."},
      {author:"지안",role:"공간 기획자",quote:"초대장부터 현장 사인까지 한 사람이 말하는 듯한 인상이 남았어요. 제작 파트너와의 소통도 세심했습니다."},
    ],
    faq: [
      {question:"첫 미팅에는 무엇을 준비하나요?",answer:"브랜드 소개와 해결하고 싶은 과제, 희망 오픈 일정을 공유해주세요. 이미 쓰고 있는 디자인 자료가 있다면 함께 살펴봅니다."},
      {question:"일부 작업만 맡길 수 있나요?",answer:"기존 아이덴티티에 맞춘 패키지나 캠페인처럼 범위가 정해진 작업도 가능합니다. 필요한 결과물과 수량을 알려주세요."},
      {question:"최종 파일은 어떻게 전달하나요?",answer:"계약에서 정한 인쇄용 파일과 디지털 에셋, 간단한 사용 가이드를 정리해 전달합니다. 서체와 사진의 사용 범위도 함께 안내합니다."},
    ],
  },
  trainer: {
    actions: [{label:"체험 상담 신청",target:"contact"},{label:"수업 일정",target:"schedule"}],
    highlights: [{value:"1:1",label:"맞춤 트레이닝"},{value:"50분",label:"개인 수업"},{value:"4인",label:"그룹 수업 정원"},{value:"성수",label:"서울 스튜디오"}],
    serviceLayout:"cards", reviewLayout:"cards", typography:"sans",
    reviews: [
      {author:"민지",role:"1:1 퍼스널 트레이닝",quote:"헬스장에 가면 늘 러닝머신만 탔어요. 지금은 수업 때 적어 둔 순서대로 혼자서도 기구를 하나씩 써 봐요."},
      {author:"현우",role:"모닝 모빌리티",quote:"출근 전 다 같이 매트를 펴는 시간이 좋아요. 네 명이 함께해도 각자에게 맞는 동작을 알려주셨어요."},
      {author:"지수",role:"4주 루틴 코칭",quote:"출장이 잦아서 매일 같은 시간에 운동하기 어려웠어요. 숙소에서 할 수 있는 짧은 루틴을 함께 짠 게 제일 좋았습니다."},
    ],
    faq: [
      {question:"운동이 처음인데 체험할 수 있나요?",answer:"네. 첫 체험은 평소 활동량과 목표를 이야기하는 시간으로 시작해요. 기본 동작을 함께 해 보고 다음 수업의 방향을 정합니다."},
      {question:"첫 수업에 무엇을 가져가야 하나요?",answer:"편한 운동복과 실내용 운동화, 개인 물병을 챙겨주세요. 매트와 소도구, 수건은 스튜디오에 준비되어 있어요."},
      {question:"예약과 일정 변경은 어떻게 하나요?",answer:"원하는 수업과 가능한 시간을 상담 양식에 남겨주세요. 일정을 확인하고 개별 연락을 드려요. 변경은 수업 전날까지 알려주세요."},
    ],
  },
} satisfies Record<string, Extras>;
