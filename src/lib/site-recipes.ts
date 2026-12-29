import { businessCopy, contactCopy } from "./business-copy";
import { navigationFor, type PageSection } from "./page-model";
import type { SiteContent } from "./schema";
import type { CoverArt } from "./cover-art";

export type Recipe<T extends string = string> = {
  title: T;
  pattern: RegExp;
  industry: SiteContent["industry"];
  design: SiteContent["layout"]["top"];
  order: PageSection[];
  examples: string;
  names: Partial<Record<PageSection, string>>;
  art: CoverArt;
  headline: string;
  guide: string;
  ask?: string;
};

// Only personalise a new draft. These are prompts to a visitor, never claims about
// a business's prices, opening times, facilities, staff or qualifications.
const visual: PageSection[] = ["projects","services","about","contact"];
const offer: PageSection[] = ["services","projects","about","contact"];
const visit: PageSection[] = ["services","about","projects","faq","contact"];
const consult: PageSection[] = ["about","services","career","faq","contact"];
const company: PageSection[] = ["about","services","projects","contact"];
const learn: PageSection[] = ["services","schedule","about","career","projects","contact"];
const gathering: PageSection[] = ["schedule","about","projects","services","contact"];
const stay: PageSection[] = ["projects","services","about","faq","contact"];

function recipe<T extends string>(
  title: T, pattern: RegExp, industry: Recipe["industry"], design: Recipe["design"], art: CoverArt,
  order: PageSection[], names: Recipe["names"], headline: string, guide: string, ask?: string,
): Recipe<T> {
  const copy = businessCopy(industry);
  const labels = {about: copy.about, services:copy.services, projects:copy.projects, contact:"문의",
    schedule:"일정", faq:"자주 묻는 질문", career:"경력", reviews:"후기", ...names};
  return {title, pattern, industry, design, art, order, names, headline, guide, ask,
    examples: order.map(key=>labels[key]).join(" · ")};
}

// Specific phrases precede general ones. "반려견 미용" is different from "미용실",
// "건설회사" from "회사", and "동물병원" from "병원".
export const recipes = [
  recipe("셰프", /셰프|쉐프|요리사|푸드디렉터|프라이빗다이닝|chef/i, "음식점", "cinema", "cloche",
    visual, {projects:"코스 사진",services:"다이닝 종류",about:"예약 전 안내",contact:"다이닝 문의"},
    "한 자리에 모이는 사람들을 위한 식사", "준비하시는 자리와 함께할 인원을 알려 주세요. 원하는 메뉴나 식사 형식도 미리 이야기해 보세요.",
    "식사 날짜와 인원, 희망 장소를 남겨 주세요."),
  recipe("프리다이빙 강사", /프리다이빙|프리다이버|freediv/i, "클래스·교육", "ocean", "fins",
    ["schedule","services","about","projects","contact"], {schedule:"다이빙 일정",services:"교육 과정",about:"강습 전 준비",projects:"다이빙 기록",contact:"강습 문의"},
    "첫 호흡부터 시작하는 프리다이빙", "교육 장소와 준비물, 참여 조건을 먼저 확인해 주세요. 체험과 단계별 과정 중 어떤 수업이 맞을지 물어보셔도 좋아요.",
    "원하는 날짜와 인원, 프리다이빙 경험을 알려 주세요."),
  recipe("크리에이티브 디렉터", /크리에이티브디렉터|아트디렉터|브랜드디렉터|(?:art|creative)director/i, "프리랜서·창작자", "studio", "direction",
    ["projects","about","services","career","contact"], {projects:"대표 프로젝트",services:"디렉팅 분야",about:"작업 방식",contact:"프로젝트 제안"},
    "브랜드가 전하고 싶은 이야기", "프로젝트를 시작한 이유와 닿고 싶은 사람을 떠올려 보세요. 필요한 결과물을 구체화하는 데 도움이 됩니다.",
    "브랜드와 작업 범위, 희망 일정을 알려 주세요."),
  recipe("퍼스널 트레이너", /퍼스널트레이|개인트레이|피티트레이너|pt강사|personaltrain|^pt$/i, "클래스·교육", "motion", "weights",
    ["services","about","schedule","projects","career","contact"], {services:"트레이닝",schedule:"체험 일정",about:"첫 운동 준비",projects:"운동 공간",contact:"체험 상담"},
    "내 페이스에 맞춰 시작하는 운동", "주로 운동할 수 있는 시간과 해 보고 싶은 동작을 생각해 보세요.",
    "운동 목표와 체험하고 싶은 시간대를 알려 주세요. 상세한 건강 정보는 남기지 마세요."),
  recipe("독서 모임", /독서모임|북클럽|독서회|북토크|bookclub/i, "모임·커뮤니티", "press", "reading",
    gathering, {schedule:"다음 모임",services:"함께 읽는 책",projects:"모임 기록",about:"참여 방법",contact:"참여 문의"},
    "한 권의 책에서 시작하는 대화", "읽고 싶은 책이나 함께 나눌 질문이 있나요? 첫 모임 전까지 읽을 분량과 준비물을 확인해 주세요.",
    "참여하고 싶은 모임과 궁금한 점을 남겨 주세요."),
  recipe("이사·운송", /이삿짐|포장이사|이사업|용달|운송|이사센터|이사$|moving/i, "이사·운송", "archive", "moving",
    offer, {services:"이사 방식",about:"견적 준비",projects:"운송 사례",contact:"이사 견적 문의"},
    "짐의 양과 이동 거리에 맞는 이사", "큰 가구나 가전이 있는지와 엘리베이터 사용 여부를 정리해 두면 견적 상담에 도움이 됩니다.",
    "이사 날짜와 출발지·도착지의 동네를 적어 주세요. 상세 주소는 나중에 확인해요."),
  recipe("도배·장판", /도배|장판|벽지|바닥재|도배사/, "도배·장판", "bloom", "rolls",
    visual, {projects:"시공 사진",services:"벽지와 바닥재",about:"시공 전 준비",contact:"시공 견적 문의"},
    "벽과 바닥에서 달라지는 분위기", "도배나 장판 교체가 필요한 공간과 짐을 옮길 수 있는지 확인해 주세요.",
    "원하는 자재와 방 개수, 대략적인 면적을 알려 주세요."),
  recipe("요가", /요가|yoga/i, "클래스·교육", "bloom", "lotus",
    learn, {services:"요가 수업",about:"수련 전 안내",schedule:"수련 일정",projects:"수련 공간",contact:"수업 문의"},
    "호흡을 따라 천천히 움직이는 시간", "원하는 수업의 강도와 분위기를 떠올려 보세요. 수련복과 매트 준비 여부도 확인할 수 있어요.",
    "관심 있는 수업과 가능한 요일을 알려 주세요."),
  recipe("독립서점", /서점|책방|북스토어|bookstore/i, "기타", "press", "shelves",
    ["services","schedule","projects","about","contact"], {services:"책방의 추천",schedule:"책방 행사",about:"책방 안내",projects:"서가 풍경",contact:"도서 문의"},
    "다음에 펼칠 책을 만나는 곳", "찾는 책이 있으면 제목과 지은이를 알려 주세요. 방문하기 전에 재고와 수령 방법을 확인할 수 있어요.",
    "책 제목이나 행사에 대해 궁금한 점을 남겨 주세요."),
  recipe("반려동물 돌봄", /펫시터|(?:반려|강아지|고양이|애견|펫).*(?:호텔|돌봄|유치원|산책)|petsitter/i, "기타", "bloom", "pet",
    visit, {services:"돌봄 종류",projects:"돌봄 환경",about:"맡기기 전 준비",contact:"돌봄 상담"},
    "함께 지내는 동안의 하루", "평소 식사와 산책 시간, 좋아하는 장난감처럼 익숙한 일상을 알려 주세요.",
    "돌봄을 원하는 날짜와 시간, 반려동물의 종류를 알려 주세요."),
  recipe("온라인 쇼핑몰", /쇼핑몰|스마트스토어|온라인숍|온라인스토어|온라인판매|편집숍|온라인샵|이커머스|ecommerce/i, "기업", "studio", "bags",
    offer, {services:"대표 상품",projects:"상품 사진",about:"구매 안내",contact:"상품 문의"},
    "어떤 상품을 찾고 계세요?", "원하는 색이나 크기를 골라 주세요. 수량과 배송 가능 일정은 주문 전에 확인해 주세요.",
    "관심 있는 상품과 옵션을 적어 주세요. 결제 정보와 배송지는 적지 마세요."),
  recipe("영상 제작자", /영상제작|영상감독|영상편집|비디오그래퍼|영상촬영|영상크리에이터|유튜버|videograph/i, "프리랜서·창작자", "cinema", "movie",
    visual, {services:"제작 분야",about:"제작 과정",projects:"영상 스틸",contact:"영상 제작 문의"},
    "움직이는 장면으로 전하는 이야기", "어디에 보여 줄 영상인지, 어떤 장면이 꼭 담겼으면 하는지 이야기해 보세요.",
    "영상 용도와 분량, 작업 일정을 알려 주세요."),
  recipe("개발자", /개발자|프로그래머|웹개발|앱개발|소프트웨어엔지니어|developer|programmer/i, "이력서·포트폴리오", "archive", "code",
    ["projects","services","career","about","contact"], {services:"개발 분야",about:"협업 방식",projects:"프로젝트",contact:"개발 협업 제안"},
    "아이디어에서 동작하는 서비스까지", "제안하실 일이 있다면 해결하려는 문제와 함께 사용할 사람을 먼저 설명해 주세요.",
    "프로젝트 목표와 필요한 역할, 일정을 알려 주세요. 계정 정보는 남기지 마세요."),
  recipe("음악 레슨", /음악레슨|피아노|바이올린|보컬|작곡레슨|음악학원|기타레슨|악기레슨|음악교습|piano/i, "클래스·교육", "cinema", "keyboard",
    learn, {services:"레슨 과정",schedule:"레슨 일정",projects:"연습실",about:"레슨 준비",contact:"레슨 문의"},
    "내가 좋아하는 곡에서 시작하는 음악", "연주해 보고 싶은 악기와 음악을 떠올려 보세요. 악기 준비와 연습 방법을 함께 물어보셔도 좋아요.",
    "관심 있는 과정과 수업 가능한 시간대를 알려 주세요."),
  recipe("동물병원", /동물병원|동물의료|수의사|동물클리닉|veterinar/i, "전문가·상담", "studio", "vet",
    visit, {services:"진료 항목",about:"내원 안내",projects:"병원 공간",contact:"진료 문의"},
    "반려동물과 함께하는 첫 방문", "방문 전에 진료 가능 시간과 함께 가져갈 자료가 있는지 확인해 주세요.",
    "방문 일정과 진료 관련 문의를 남겨 주세요. 급한 진료는 온라인 답변을 기다리지 마세요."),
  recipe("반려동물 미용", /(?:반려|강아지|고양이|애견|펫|pet).*(?:미용|그루밍|살롱|groom)|애견샵/i, "미용·네일", "bloom", "grooming",
    visual, {projects:"미용 사진",services:"미용 안내",about:"방문 준비",contact:"미용 예약 문의"},
    "우리 아이에게 어울리는 스타일", "평소 빗질할 때 불편해하는 곳이나 낯선 환경에서의 반응을 알려 주시면 상담에 도움이 돼요.",
    "반려동물의 종류와 원하는 스타일, 방문 희망일을 남겨 주세요."),
  recipe("치과", /치과|치의원|치괴|dental|dentist/i, "전문가·상담", "archive", "dental",
    visit, {services:"진료 과목",about:"첫 방문 안내",projects:"진료 공간",career:"의료진 소개",contact:"진료 예약 문의"},
    "첫 진료를 앞둔 분을 위한 안내", "진료를 원하는 요일과 시간대를 알려 주세요. 방문 전에는 예약 확정 여부를 확인해 주세요.",
    "예약 관련 문의만 남겨 주세요. 진료 기록이나 주민등록번호는 입력하지 마세요."),
  recipe("피부과", /피부과|피부의원|dermatolog/i, "전문가·상담", "archive", "skin",
    visit, {services:"진료 과목",about:"진료 안내",career:"의료진 소개",projects:"진료 공간",contact:"진료 문의"},
    "피부 진료와 방문에 관한 안내", "진료 시간과 방문 절차가 궁금하시면 먼저 문의해 주세요. 문의만으로 예약이 확정되지는 않습니다.",
    "희망 방문 시간만 알려 주세요. 증상 사진이나 건강 정보는 남기지 마세요."),
  recipe("한의원", /한의원|한방병원|한의사/, "전문가·상담", "press", "herbs",
    consult, {services:"진료 분야",about:"내원 안내",career:"의료진 소개",projects:"한의원 공간",contact:"진료 문의"},
    "한의원 방문 전 궁금한 점을 물어보세요.", "처음 방문하신다면 접수 시간과 준비할 사항을 미리 확인해 주세요.",
    "방문 희망일과 연락 가능한 시간을 알려 주세요. 개인의 진료 내역은 적지 마세요."),
  recipe("병원·의원", /병원|내과의원|안과의원|의료원|의원$|의료기관|clinic|hospital/i, "전문가·상담", "archive", "care",
    visit, {services:"진료 과목",about:"첫 방문 안내",career:"의료진 소개",projects:"진료 공간",contact:"진료 문의"},
    "처음 방문하시는 분께", "진료가 가능한 시간과 접수 방법은 방문 전에 확인해 주세요.",
    "예약 방법이나 방문 시간을 문의해 주세요. 개인의 건강 정보는 입력하지 마세요."),
  recipe("피부관리실", /피부관리|피부미용|에스테틱|스킨케어|피부샵|피부숍|피부케어|skincare/i, "미용·네일", "studio", "botanic",
    offer, {services:"관리 프로그램",projects:"관리 공간",about:"방문 안내",contact:"관리 예약 문의"},
    "나를 돌보는 시간", "원하는 관리와 편안하게 머물 수 있는 시간대를 먼저 생각해 보세요.",
    "관심 있는 관리 프로그램과 방문 희망일을 알려 주세요."),
  recipe("웨딩스튜디오", /웨딩스튜디오|웨딩촬영|웨딩스냅|결혼사진|weddingstudio/i, "사진작가", "studio", "wedding",
    visual, {about:"촬영 준비",services:"촬영 안내",projects:"웨딩 사진",contact:"웨딩 촬영 문의"},
    "두 사람이 기억하고 싶은 장면", "함께 좋아하는 장소나 오래 간직하고 싶은 표정을 떠올려 보세요. 원하는 분위기를 이야기하는 좋은 출발점이 됩니다.",
    "촬영 희망일과 지역, 두 분이 원하는 분위기를 알려 주세요."),
  recipe("캠핑장", /캠핑|야영장|글램핑|camping|glamping/i, "펜션·숙박", "ocean", "camp",
    stay, {services:"사이트 안내",about:"이용 방법",projects:"캠핑장 사진",faq:"캠핑 준비",contact:"캠핑 예약 문의"},
    "자연 속에서 보내는 하루", "텐트 크기와 일행에 따라 필요한 자리가 달라요. 전기 사용과 차량 진입 여부도 미리 확인해 보세요.",
    "희망 날짜와 인원, 장비 종류를 알려 주세요. 예약 확정 여부는 따로 확인해 주세요."),
  recipe("풀빌라", /풀빌라|poolvilla/i, "펜션·숙박", "ocean", "pool",
    stay, {services:"객실 안내",about:"이용 안내",projects:"객실과 수영장",contact:"숙박 예약 문의"},
    "물가에서 쉬어 가는 시간", "수영장 이용 시간과 객실별 이용 조건은 예약하기 전에 확인해 주세요.",
    "입실·퇴실 희망일과 인원, 객실에 관해 궁금한 점을 남겨 주세요."),
  recipe("베이커리", /베이커리|베이커뤼|빵집|제과점|제빵|제과|bakery|boulangerie/i, "카페", "press", "bread",
    offer, {services:"빵과 디저트",projects:"빵과 공간",about:"베이커리 안내",contact:"주문 문의"},
    "오늘은 어떤 빵이 떠오르세요?", "찾으시는 빵이 있다면 방문 전에 준비 여부를 확인해 보세요. 선물할 때 필요한 수량도 함께 문의해 주세요.",
    "원하는 종류와 수량, 찾으러 오실 날짜를 남겨 주세요."),
  recipe("카페", /카페|까페|커피|디저트|coffee|caf[eé]/i, "카페", "press", "coffee",
    offer, {projects:"매장 사진",contact:"방문 안내"},
    "잠시 머무는 커피 한 잔의 시간", "좋아하는 커피나 찾는 디저트가 있다면 들르기 전에 물어보세요. 여럿이 방문할 때는 인원도 함께 알려 주세요."),
  recipe("고깃집", /고깃집|고기집|삼겹살|갈비집|한우구이|숯불구이|바비큐|bbq/i, "음식점", "noir", "grill",
    offer, {services:"구이 메뉴",projects:"메뉴와 공간",about:"방문 안내",contact:"식사 예약 문의"},
    "불판을 사이에 둔 즐거운 식사", "모임 날짜와 인원을 알려 주세요. 함께 앉을 자리나 메뉴 구성이 궁금할 때도 문의하실 수 있어요.",
    "희망 시간과 인원, 주문할 메뉴에 관해 궁금한 점을 남겨 주세요."),
  recipe("횟집", /횟집|회집|생선회|사시미|해산물식당|스시|초밥/, "음식점", "ocean", "catch",
    offer, {services:"메뉴 안내",projects:"음식 사진",about:"방문 안내",contact:"메뉴 문의"},
    "바다에서 식탁으로", "오늘 드시고 싶은 어종이 있다면 먼저 문의해 주세요. 방문이나 포장에 필요한 시간도 확인해 보세요.",
    "궁금한 메뉴와 희망 날짜, 인원을 알려 주세요."),
  recipe("이탈리안 레스토랑", /이탈리안|이탈리아(?:요리|식당)|파스타|트라토리아|이태리|italian/i, "음식점", "studio", "pasta",
    offer, {services:"메뉴",projects:"음식과 공간",about:"레스토랑 안내",contact:"식사 예약 문의"},
    "함께 나누는 이탈리아의 맛", "천천히 즐길 식사나 특별한 모임을 계획하고 있나요? 자리와 메뉴에 관한 질문을 남겨 주세요.",
    "방문 희망일과 인원을 알려 주세요. 예약은 확정 안내를 확인해 주세요."),
  recipe("음식점", /음식점|식당|레스토랑|맛집|다이닝|주점|분식|피자|치킨|국밥|한식|restaurant/i, "음식점", "press", "table",
    offer, {contact:"방문 안내"}, "오늘 함께할 한 끼", "원하는 메뉴와 방문 인원을 알려 주세요. 단체 식사를 준비 중이라면 날짜와 시간도 함께 남겨 주세요."),
  recipe("건설회사", /건설|종합건축|건축시공|토목|시공사|construction/i, "기업", "noir", "cranes",
    ["projects","services","about","career","contact"],
    {about:"시공 전 준비",services:"시공 분야",projects:"시공 사례",career:"회사 연혁",contact:"견적 문의"},
    "건축을 계획하는 첫 단계부터", "신축이나 증축을 계획 중이라면 건물의 용도, 대략적인 규모와 희망 일정을 정리해 보세요.",
    "현장 지역과 시공 범위, 상담을 원하는 시기를 알려 주세요."),
  recipe("전기·설비", /설비|전기(?:공사|업|시공|시설|기사|수리)|배관|누수|보일러|냉난방|전기$/,"설비","archive","wiring",
    visit, {about:"작업 전 준비",services:"설비 작업",projects:"작업 사례",contact:"견적 문의"},
    "현장에 필요한 작업을 알려 주세요.", "설치와 교체, 점검 중 어떤 작업이 필요한지 적어 주세요. 현장 규모와 건물 종류도 도움이 됩니다.",
    "현장의 시·군·구와 원하는 작업 일정을 남겨 주세요."),
  recipe("청소업체", /청소|클리닝|cleaning/i,"청소","archive","clean",
    ["services","projects","faq","about","contact"], {about:"청소 전 준비",services:"청소 범위",projects:"청소 사례",contact:"청소 견적 문의"},
    "어떤 공간의 청소가 필요하신가요?", "청소할 곳의 크기와 짐이 있는지, 신경 쓰이는 부분은 어디인지 정리해 주세요.",
    "공간 유형과 대략적인 면적, 희망일을 남겨 주세요."),
  recipe("자동차 정비소", /자동차정비|차량정비|정비소|카센터|카센타|자동차수리|타이어|공업사/,"설비","noir","garage",
    visit, {about:"입고 전 안내",services:"정비 항목",projects:"정비 현장",contact:"정비 문의"},
    "점검이 필요한 순간", "불편한 점이 언제부터 있었는지, 주행 중인지 정차 중인지 알려 주시면 상담에 도움이 됩니다.",
    "차종과 점검을 원하는 항목, 방문 희망일을 남겨 주세요."),
  recipe("인테리어", /인테리어|시공|리모델링|건축|조경|공간디자인|interior/i, "인테리어", "noir", "build",
    ["projects","services","about","reviews","contact"], {contact:"견적 문의"},
    "공간을 바꾸는 첫 번째 질문", "지금 공간에서 가장 불편한 점과 꼭 남기고 싶은 부분을 떠올려 보세요. 원하는 변화의 기준이 됩니다."),
  recipe("법률사무소", /법률|법무|변호사|법무사|로펌|lawfirm|lawyer/i, "전문가·상담", "noir", "office",
    consult, {services:"법률 상담 분야",about:"상담 준비",career:"구성원 소개",projects:"사무소 소개",contact:"법률 상담 문의"},
    "법률 상담을 준비하고 계신가요?", "처음에는 어떤 분야의 상담이 필요한지 간략히 알려 주세요. 상담이 정해지기 전에는 서류 원본과 상대방 정보를 보내지 마세요.",
    "상담 분야와 연락 가능한 시간을 적어 주세요. 사건의 구체적인 내용은 적지 마세요."),
  recipe("세무사무소", /세무|회계사|기장대행|세무법인|accountant/i, "전문가·상담", "archive", "accounts",
    ["services","about","faq","career","contact"],{about:"상담 준비",services:"세무 업무",career:"구성원 소개",projects:"사무소 소개",contact:"세무 상담 문의"},
    "상황에 맞는 세무 상담의 시작", "사업을 준비 중인지 운영 중인지, 신고와 기장 중 무엇이 궁금한지 알려 주세요.",
    "상담 주제와 연락 가능한 시간을 남겨 주세요. 세금 신고 자료나 개인 식별번호는 적지 마세요."),
  recipe("부동산", /부동산|공인중개|중개사무|공인중계|realestate/i, "전문가·상담", "press", "property",
    ["projects","services","about","faq","contact"],{about:"상담 준비",services:"중개 분야",projects:"매물 안내",contact:"매물 문의"},
    "어떤 동네에서 지내고 싶으세요?", "우선순위를 정해 보세요. 출퇴근 거리, 필요한 방 수, 이사 시기가 집을 찾는 기준이 될 수 있어요.",
    "찾는 지역과 거래 유형, 원하는 조건을 간단히 알려 주세요."),
  recipe("영어학원", /영어(?:전문)?(?:학원|교습|교실|공부방|과외)|어학원|영어회화|englishacademy/i, "클래스·교육", "press", "books",
    learn, {about:"학습 목표 정하기",career:"강사진",services:"수업 안내",schedule:"시간표",projects:"수업 풍경",contact:"수강 문의"},
    "어떤 영어를 배우고 싶나요?", "소리 내어 읽기, 대화하기, 글쓰기 가운데 가장 자신 있게 하고 싶은 일을 떠올려 보세요.",
    "학습 목표와 수업을 원하는 요일을 남겨 주세요. 학생의 실명이나 학교는 적지 않으셔도 됩니다."),
  recipe("수학학원", /수학(?:전문)?(?:학원|교습|교실|공부방|과외)|수학교육|mathacademy/i, "클래스·교육","archive","drafting",
    ["services","about","schedule","career","projects","contact"], {about:"수업 전 준비",career:"강사진",services:"수업 과정",schedule:"수업 일정",projects:"학습 공간",contact:"수강 문의"},
    "어디에서 풀이가 막히나요?", "어렵게 느껴지는 단원과 평소 문제를 풀 때 고민되는 과정을 간단히 정리해 보세요.",
    "배우고 싶은 과정과 가능한 요일을 남겨 주세요. 학교나 성적표는 필요하지 않아요."),
  recipe("헬스장", /헬스장|피트니스|휘트니스|헬쓰장|체육관|헬스클럽|gym|fitness/i, "클래스·교육","motion","movement",
    ["projects","services","schedule","about","contact"], {about:"첫 방문 준비",projects:"시설 사진",services:"운동 프로그램",schedule:"운동 일정",contact:"이용 문의"},
    "내 생활에 맞는 운동의 시작", "운동을 꾸준히 할 수 있는 시간대를 생각해 보세요. 이용 방법이나 필요한 준비물도 먼저 문의해 보세요.",
    "관심 있는 운동과 시설을 이용하고 싶은 시간을 알려 주세요."),
  recipe("필라테스", /필라테스|필라테쓰|필라테수|pilates/i, "클래스·교육","studio","pilates",
    learn,{services:"수업 안내",schedule:"수업 일정",about:"첫 수업 준비",career:"강사 소개",projects:"수업 공간",contact:"수업 상담"},
    "호흡에 맞추는 나만의 움직임", "처음 배우는지 경험이 있는지 알려 주세요. 수업 인원이나 준비물이 궁금하다면 시작 전 상담에서 확인할 수 있어요.",
    "희망 요일과 시간대, 관심 있는 수업을 알려 주세요."),
  recipe("수상 스포츠", /다이빙|서핑|수영|스쿠버|diving|surfing/i, "클래스·교육","ocean","harbor",
    ["schedule","services","projects","about","contact"], {services:"강습 안내",projects:"활동 사진",about:"참여 준비",contact:"강습 문의"},
    "물속에서 시작하는 새로운 경험", "처음 시작한다면 준비물과 참여 조건을 먼저 확인해 주세요. 경험이 있다면 배워 보고 싶은 기술을 알려 주세요.",
    "참여 희망일과 강습 경험을 알려 주세요."),
  recipe("강사·트레이너", /강사|트레이너|교사|클래스|교육|수업|요가|코치|학원|트레이닝|trainer|yoga/i, "클래스·교육","motion","lesson",
    ["about","career","services","schedule","projects","reviews","contact"], {about:"강사 소개",services:"수업 안내",schedule:"수업 일정",contact:"상담"},
    "배우고 싶은 것부터 이야기해요.", "어떤 목표를 갖고 계신가요? 수업을 고를 때는 지금까지의 경험과 원하는 학습 속도도 중요합니다."),
  recipe("사진작가", /사진작가|사진관|촬영|포토그래퍼|photographer/i, "사진작가","archive","studio",
    visual, {contact:"촬영 문의"}, "기억하고 싶은 한 장면", "특별한 날의 기록부터 자연스러운 일상까지, 어떤 모습을 남기고 싶은지 편하게 이야기해 주세요."),
  recipe("꽃집", /꽃집|플로리스트|플라워|화원|florist/i,"꽃집","bloom","garden",
    ["projects","services","about","contact"], {contact:"주문 문의"},
    "꽃으로 전하고 싶은 마음", "선물할 분이 좋아하는 색이나 꽃, 어떤 날을 위한 꽃인지 들려주세요. 한 가지 색만 정해도 좋은 시작이에요."),
  recipe("네일아트", /네일|네일숍|네일샵|페디큐어|매니큐어|nail/i, "미용·네일", "studio", "nail",
    visual, {about:"방문 전 안내",services:"시술 안내",projects:"네일 디자인",contact:"네일 예약 문의"},
    "손끝에 담고 싶은 색과 디자인", "마음에 드는 색상이나 디자인이 있나요? 기존 네일을 지워야 한다면 예약할 때 함께 알려 주세요.",
    "원하는 디자인과 방문 날짜, 제거 여부를 남겨 주세요."),
  recipe("미용실", /헤어|미용실|이발|바버숍|바버샵|hair|barber/i, "미용·네일", "bloom", "hair",
    ["projects","services","reviews","about","contact"], {about:"방문 전 안내",projects:"헤어스타일",services:"시술 안내",contact:"예약 문의"},
    "아침마다 손질하기 좋은 스타일을 찾아보세요.", "원하는 길이와 평소 머리를 손질하는 방법을 들려주세요. 참고할 스타일이 있다면 방문할 때 보여 주세요.",
    "원하는 시술과 방문할 수 있는 날짜를 남겨 주세요."),
  recipe("미용·네일", /미용|뷰티|살롱|왁싱|속눈썹/i,"미용·네일","bloom","makeup",
    ["projects","services","reviews","about","contact"], {services:"시술 안내",contact:"예약 문의"},
    "나에게 어울리는 스타일", "좋아하는 스타일과 평소 관리 방법을 들려주세요. 시술 전에 궁금한 점도 편하게 물어보세요."),
  recipe("펜션·숙박", /숙박|숙소|펜션|팬션|호텔|민박|스테이|게스트하우스|pension|hotel/i,"펜션·숙박","cinema","forest",
    stay, {services:"객실 안내",contact:"숙박 문의",faq:"이용 안내",about:"머무르기 전"},
    "잠시 쉬어 가고 싶은 날", "도착 시간과 함께 머물 인원에 따라 필요한 공간이 달라집니다. 객실 선택 전에 이용 조건을 확인해 주세요."),
  recipe("농수산물 판매", /농수산물|농산물|수산물|영농|산지직송|농장|과수원/,"기업","press","produce",
    ["services","projects","about","faq","contact"], {services:"판매 상품",projects:"산지 소식",about:"주문 방법",contact:"상품 주문 문의"},
    "식탁에 오를 제철 먹거리", "찾고 계신 품목과 필요한 양을 알려 주세요. 출하 시기나 포장 단위는 주문 전에 확인해 보세요.",
    "관심 있는 상품과 수량, 받고 싶은 시기를 남겨 주세요. 상세 배송지는 적지 마세요."),
  recipe("제조업체", /제조|가공업|생산공장|제작공장|manufactur/i, "기업", "archive","workshop",
    ["services","projects","about","career","contact"], {services:"생산 분야",projects:"제작 사례",about:"견적 준비 사항",career:"연혁",contact:"제작 견적 문의"},
    "도면이 제품이 되기까지", "필요한 규격과 소재, 예상 수량을 정리해 주세요. 상세 도면이나 기밀 자료는 상담 전에 올리지 마세요.",
    "제품 용도와 희망 제작 일정, 견적에 필요한 질문을 적어 주세요."),
  recipe("IT 스타트업", /스타트업|소프트웨어|saas|it(?:기업|업체|회사)|개발사|startup/i, "기업", "motion","network",
    company, {services:"제품과 서비스",projects:"프로젝트",about:"도입 전 확인",contact:"제품 문의"},
    "제품으로 어떤 문제를 풀고 싶으신가요?", "지금 사용 중인 방식에서 가장 어려운 점을 알려 주세요. 팀 규모와 도입 시기도 함께 생각해 보세요.",
    "관심 있는 기능과 사용 환경을 남겨 주세요. 계정 정보는 적지 마세요."),
  recipe("포트폴리오", /포트폴리오|포토폴리오|이력서|portfolio|résumé/i,"이력서·포트폴리오","archive","folio",
    ["projects","about","career","services","contact"],{services:"경험과 역량",projects:"주요 작업",about:"함께할 일",contact:"협업 제안"},
    "어떤 일을 함께할까요?", "역할과 프로젝트의 방향을 알려 주세요. 보고 싶은 작업이나 경험에 대해 질문을 남겨 주셔도 좋아요.",
    "제안하실 업무와 가능한 일정을 남겨 주세요."),
  recipe("프리랜서 디자이너", /프리랜서|디자이너$|그래픽디자인|브랜드디자인|디렉터|freelanc|designer/i,"프리랜서·창작자","studio","print",
    visual, {about:"의뢰 전 준비",services:"디자인 분야",projects:"디자인 작업",contact:"작업 문의"},
    "머릿속의 이미지를 들려주세요.", "무엇을 어디에 사용할지, 어떤 인상을 전하고 싶은지부터 이야기해요. 원하는 결과물의 형태도 함께 알려 주세요.",
    "필요한 디자인과 작업을 마치고 싶은 시기를 알려 주세요."),
  recipe("교회·종교단체", /교회|종교단체|성당|사찰|예배|church/i,"모임·커뮤니티","press","window",
    gathering, {schedule:"모임 일정",about:"첫 방문 안내",services:"모임 소개",projects:"활동 사진",contact:"방문 문의"},
    "처음 찾아오시는 분께", "모임 시간과 찾아오는 길, 참여 방법에 대해 궁금하신 점을 물어보세요.",
    "방문을 희망하는 날짜와 관심 있는 모임을 남겨 주세요."),
  recipe("비영리단체", /비영리|자원봉사|시민단체|ngo|npo|nonprofit/i,"모임·커뮤니티","bloom","gather",
    ["about","projects","schedule","services","contact"], {about:"참여 방법",services:"활동 분야",projects:"활동 기록",schedule:"활동 일정",contact:"참여 문의"},
    "함께할 수 있는 일을 찾아보세요.", "관심 있는 활동과 참여 가능한 시간을 알려 주세요. 단체로 함께하고 싶다면 어떤 방식의 협업을 생각하고 계신지도 들려주세요."),
  recipe("행사·이벤트", /행사|이벤트|축제|콘퍼런스|컨퍼런스|전시회|마켓|페스티벌|event|festival/i,"행사·프로젝트","motion","stage",
    gathering, {schedule:"행사 일정",about:"참가 안내",services:"프로그램",projects:"현장 기록",contact:"참가 문의"},
    "함께하고 싶은 프로그램이 있나요?", "참여하고 싶은 프로그램과 인원을 정한 뒤 신청 방법을 확인해 주세요. 문의만으로 참가 신청이 완료되지는 않아요.",
    "행사 참여나 프로그램에 관해 궁금한 점을 알려 주세요."),
  recipe("공방", /공방|(?:공예|도자기|도예|핸드메이드)(?:작업실|전문점|가게|숍|샵|판매|$)/,"공방","studio", "clay",
    ["projects","services","schedule","about","contact"], {projects:"작품",services:"수업과 주문",contact:"주문 문의"},
    "손끝에서 시작하는 이야기", "원하는 모양과 쓰임을 이야기해 주세요. 수업을 찾고 계신다면 만들고 싶은 작품과 인원을 알려 주세요."),
  recipe("기업", /기업|회사|법인|유통|에이전시/,"기업","archive","towers", company, {about:"회사 소개",contact:"사업 문의"},
    "함께 만들 다음 프로젝트", "협업을 계획 중이라면 필요한 분야와 프로젝트의 목적, 예상 일정을 알려 주세요."),
];

export type IndustryTitle = (typeof recipes)[number]["title"];
const titles = new Set<string>(recipes.map((entry) => entry.title));
export function isIndustryTitle(title: string): title is IndustryTitle {
  return titles.has(title);
}

// Build the exact-name index once. The live picker produces eight previews
// per edit, so don't repeatedly normalise all labels for every card.
export function compactName(value: string) {
  return value.normalize("NFKC").replace(/[\s·ㆍ&/]+/gu, "").toLowerCase();
}
const byTitle = new Map(recipes.map((item) => [compactName(item.title), item]));

// Suggest a correction only for known standalone misspellings. Never
// silently rename a business, a brand, or a more specific free-form service.
const spelling = new Map([
  ["헬쓰장", "헬스장"], ["필라테쓰", "필라테스"], ["필라테수", "필라테스"],
  ["치괴", "치과"], ["공인중계사", "공인중개사"], ["베이커뤼", "베이커리"],
  ["까페", "카페"],
]);

export function suggestedSpecialty(value: string) {
  return spelling.get(compactName(value));
}

export function matchRecipe(text: string) {
  const compact = compactName(text);
  if (!compact) return;
  return byTitle.get(compact) ?? recipes.find((item) => item.pattern.test(compact));
}

export function setRecommendedOrder(c: SiteContent, specialty: string, recipe = matchRecipe(specialty)) {
  if (!recipe) return c;
  const copy = businessCopy(c.industry);
  const contact = contactCopy(c);
  const nav = navigationFor(c);
  c.navigation = {
    ...nav,
    order: [...recipe.order, ...nav.order.filter((key) => !recipe.order.includes(key as PageSection))],
    hidden: [],
    names: { services: copy.services, projects: copy.projects, ...recipe.names },
  };
  c.headings = {
    ...c.headings,
    projectsTitle: recipe.names.projects ?? copy.projects,
    servicesTitle: recipe.names.services ?? copy.servicesTitle,
    aboutTitle: recipe.names.about ?? copy.about,
    contactTitle: recipe.ask ? recipe.names.contact : contact.contactTitle,
    contactIntro: recipe.ask ?? contact.contactIntro,
  };
  return c;
}
