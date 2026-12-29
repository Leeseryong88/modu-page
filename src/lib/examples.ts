import { extras } from "./example-extras";
import { EMPTY_CONTENT, type SiteContent, type SiteImage } from "./schema";

// Fictional examples. A user can explicitly copy one into their own private draft.
export type BusinessExample = {
  audience: "개인·창작자" | "전문가" | "클래스·모임" | "매장·비즈니스";
  slug: string; category: string; purpose: string; summary: string; tone: string;
  hero: string; detail: string; content: SiteContent; imageSources: Record<string, string>;
};
type ExampleInput = Omit<BusinessExample, "content" | "imageSources" | "detail"> & {
  extras?: typeof extras[keyof typeof extras];
  illustrate?:boolean;
  schedule?: SiteContent["schedule"]; navigation?: SiteContent["navigation"]; gallery?:SiteContent["gallery"];
  specialty?: string; career?: SiteContent["career"]; headings?: SiteContent["headings"];
  name: string; industry: SiteContent["industry"]; region: string; tagline: string; about: string;
  color: SiteContent["color"]; hours: string; layout: SiteContent["layout"]; phone?: string;
  services: [string, string, string?][]; photos: [title: string, description: string, image: string, meta?:string][];
};
function example(data: ExampleInput, index: number): BusinessExample {
  const id = (n: number) => `00000000-0000-4000-8000-${String(index * 100 + n).padStart(12, "0")}`;
  const photo = (n: number): SiteImage => {
    const file = n === 1 ? data.hero : data.photos[n-20][2];
    if (data.specialty) {
      if (n === 1) return { id: id(n), width: 1672, height: 941 };
      const size = data.slug === "trainer" ? 820 : 414;
      return { id: id(n), width:size, height:size };
    }
    const width = file.startsWith("/images/examples-expanded/") || file.startsWith("/images/use-cases/")
      ? 1440 : 1536;
    return { id: id(n), width, height: width * 2 / 3 };
  };
  return {
    audience: data.audience, slug: data.slug, category: data.category, purpose: data.purpose, summary: data.summary, tone: data.tone,
    hero: data.hero, detail: data.photos[0][2], imageSources: { [id(1)]: data.hero, ...Object.fromEntries(data.photos.map((photo, i) => [id(20 + i), photo[2]])) },
    content: {
      ...EMPTY_CONTENT, ...data.extras, name: data.name, industry: data.industry, region: data.region, tagline: data.tagline,
      about: data.about, phone: data.phone ?? "010-0000-0000", kakao: data.audience === "매장·비즈니스" ? "https://pf.kakao.com/example" : "", hours: data.hours,
      color: data.color, hero: photo(1),
      layout: data.layout,
      ...(data.illustrate ? {illustrate:true} : {}),
      ...(data.schedule ? {schedule:data.schedule} : {}),
      ...(data.navigation ? {navigation:data.navigation} : {}),
      ...(data.gallery ? {gallery:data.gallery} : {}),
      ...(data.specialty ? {specialty: data.specialty, career: data.career, headings: data.headings} : {}),
      services: data.services.map(([title, description, meta], i) => ({ id: id(i + 3), title, description, ...(meta ? {meta} : {}) })),
      projects: data.photos.map(([title, description, , meta], i) => ({ id: id(i + 6), title, description, ...(meta ? {meta} : {}), image: photo(20 + i) })),
    },
  };
}
const portraits = "/images/examples-expanded";
export const SIGNATURES: BusinessExample[] = [
  example({
    extras: extras.chef,
    slug: "chef", audience: "전문가", category: "셰프 · 푸드 디렉터", name: "Jun Seo", specialty: "Chef & Food Director",
    industry: "전문가·상담", region: "서울", color: "charcoal", tone: "#212121", phone: "",
    layout: { top: "cinema", middle: "list", bottom: "compact" },
    purpose: "다이닝과 브랜드 협업", summary: "계절을 담은 요리와 셰프의 경력을 함께 소개합니다.",
    hero: `${portraits}/chef.webp`, tagline: "계절의 맛을 한 접시에 담습니다.",
    about: "서울에서 요리하는 셰프 서준입니다.\n시장에서 만나는 제철 재료를 중심으로 코스를 짭니다. 식탁에 오르기 전의 이야기를 찾아 산지를 여행하고, 그곳에서 배운 조리법을 레스토랑과 브랜드의 메뉴로 풀어냅니다.",
    headings: { careerTitle:"주방에서 걸어온 길", projectsIntro:"메뉴를 구상하는 순간부터 마지막 접시가 놓이기까지, 식탁 너머의 풍경을 기록합니다.", servicesIntro:"인원과 장소에 맞춰 계절 메뉴와 프로그램을 함께 정합니다.", aboutTitle: "시장에서 시작되는 코스", servicesKicker: "SERVICES", servicesTitle: "함께 만드는 식탁", projectsTitle: "다이닝 기록", projectsKicker: "SELECTED WORK", contactTitle: "협업과 다이닝 문의", contactIntro: "행사 날짜와 인원, 공간을 알려주시면 함께 메뉴를 구상합니다.", inquiryTitle: "어떤 자리를 준비하고 계신가요?" },
    career: [{ period: "2023 — 현재", title: "키친 서준 · 오너 셰프", detail:"한 달에 한 번 산지를 찾아 생산자를 만나고, 제철 재료를 주제로 작은 저녁 식사회를 엽니다." }, { period: "2019 — 2023", title: "스튜디오 온 · 메뉴 개발 디렉터",detail:"지역 농가와 함께 제철 채소를 활용한 레시피를 개발하고 식품 브랜드의 촬영을 디렉팅했습니다." }, {period:"2015 — 2019", title:"비스트로 해원 · 수셰프", detail:"생선과 해산물 코스를 맡아 매일 달라지는 수확량에 맞춰 메뉴를 구성했습니다." }],
    hours: "", services: [["프라이빗 다이닝", "예약한 한 팀을 위해 다섯 코스를 준비합니다. 못 드시는 재료를 알려주시면 각 접시를 조정합니다.","4–8인 · 저녁 2시간"], ["메뉴 개발", "원재료의 맛을 살리는 조리법을 찾고, 매장에서 재현할 수 있도록 표준 레시피와 조리 가이드를 전달합니다.","브랜드 협업 · 4주부터"], ["쿠킹 클래스", "아침 시장에서 재료를 고르고 주방으로 돌아와 전채와 본 요리를 완성합니다.","시장 투어 포함 · 6명 정원"]],
    photos: [["봄의 흰살생선","달래와 딜 오일을 곁들인 첫 접시",`${portraits}/chef-1.webp`,"2026 봄 · 다이닝"],["불의 온도","조리 과정을 담은 브랜드 필름",`${portraits}/chef-2.webp`,"2025 가을 · 푸드 스타일링"],["서울의 저녁","해 질 무렵 시작하는 네 사람의 만찬",`${portraits}/chef-3.webp`,"2025 여름 · 프라이빗 디너"]],
  }, 101),
  example({
    extras: extras.diver,
    slug: "diver", audience: "클래스·모임", category: "프리다이빙 강사", name: "Jin Park", specialty: "Freediver & Photographer",
    industry: "클래스·교육", region: "제주", color: "navy", tone: "#00365d", phone: "",
    layout: { top: "ocean", middle: "gallery", bottom: "banner" },
    navigation:{mode:"scroll",order:["schedule","services","projects","about","career","reviews","faq"],hidden:[],names:{projects:"수중 사진",services:"강습 안내"}},
    gallery:"tiles",
    illustrate:true,
    schedule:[
      {id:"11111111-0000-4000-8000-000000000001",title:"제주 바다 입문반",date:"2027-03-06",until:"",start:"10:00",end:"13:00",place:"제주 서귀포",detail:"입문자를 위한 소규모 수업입니다. 준비물은 신청 후 안내합니다.",url:"",status:"open"},
      {id:"11111111-0000-4000-8000-000000000002",title:"수중 프로필 촬영",date:"2027-03-13",until:"2027-03-14",start:"",end:"",place:"제주 성산",detail:"개인별 촬영과 보정본을 제공합니다.",url:"",status:"closed"},
    ],
    purpose: "강습과 촬영 의뢰", summary: "수중 사진과 강습 과정을 보여주고 투어 문의를 받습니다.",
    hero: `${portraits}/diver.webp`, tagline: "한 번의 호흡, 그 아래의 세계.",
    about: "제주에서 프리다이빙을 가르치고 수중 사진을 찍는 박진입니다.\n수심보다 편안한 움직임에 집중합니다. 처음 물에 들어서는 순간부터 버디와 바다를 누비기까지, 각자의 속도에 맞춰 함께합니다.",
    headings: {careerTitle:"바다에서 쌓은 시간",scheduleTitle:"강습과 투어 일정",scheduleIntro:"처음 오신다면 입문반을 선택해 주세요. 바다 수업은 기상 상황에 따라 날짜나 장소를 조정할 수 있습니다.",projectsIntro:"제주의 수면 아래에서 만난 빛과 움직임을 담았습니다. 사진을 눌러 전체 장면을 감상하세요.",servicesIntro:"첫 잠수부터 야외 촬영까지, 경험에 맞는 프로그램을 선택하세요. 장비 대여는 신청할 때 함께 문의해 주세요.",aboutTitle: "물 안에서 만나는 나", servicesTitle: "강습과 촬영", servicesKicker: "PROGRAMS", projectsTitle: "바다의 장면들", projectsKicker: "PORTFOLIO", contactTitle: "다음 다이빙을 함께해요.", contactIntro: "희망 날짜와 경험 수준을 알려주세요.", inquiryTitle: "강습과 투어 문의" },
    career: [{ period: "2022 — 현재", title: "제주 프리다이빙 강사 · 수중 포토그래퍼", detail:"제주 서귀포를 기반으로 입문 과정과 해양 투어를 운영하고 있습니다." }, { period: "2021", title: "사진전 〈수면 아래〉 전시",detail:"같은 해안에서 사계절 동안 기록한 열두 점의 사진으로 첫 개인전을 열었습니다."},{period:"2019",title:"독립 수중 촬영 시작",detail:"여행 매거진의 제주 특집을 시작으로 바다에 사는 사람들을 기록합니다." }],
    hours: "화요일 – 일요일 · 09:00 – 18:00", services: [["입문 과정", "물에 들어가기 전 호흡과 이완을 익히고, 수영장에서 짝과 함께 첫 잠수를 연습합니다. 수영 경험과 관계없이 신청할 수 있어요.", "실내 풀 · 3시간 · 정원 4인"], ["제주 투어", "그날의 바람과 물때에 맞춰 다이빙 포인트를 정합니다. 버디와 함께 해안선을 따라가며 제주의 수중 지형을 만나요.", "제주 남부 · 반일 · 자격증 소지자"], ["수중 촬영", "무드와 의상 상담부터 포인트 선정, 촬영과 색보정까지 함께합니다. 개인 프로필과 브랜드 캠페인 모두 가능합니다.", "일대일 · 사전 상담 · 보정본 5컷"]],
    photos: [["빛의 틈","동굴 사이로 스며드는 여름 햇살",`${portraits}/diver-1.webp`,"서귀포 · 2026"],["느린 만남","노을 아래 스쳐 간 바다거북",`${portraits}/diver-2.webp`,"성산 · 2025"],["버디","두 사람이 함께 내려가는 길",`${portraits}/diver-3.webp`,"문섬 · 2025"]],
  }, 102),
  example({
    extras: extras.director,
    slug: "director", audience: "개인·창작자", category: "크리에이티브 디렉터", name: "Yuna Lee", specialty: "Creative Director",
    industry: "프리랜서·창작자", region: "서울", color: "brown", tone: "#754732", phone: "",
    layout: { top: "studio", middle: "story", bottom: "compact" },
    illustrate:true, gallery:"masonry",navigation:{mode:"scroll",order:["projects","about","services","career","schedule","reviews","faq"],names:{projects:"작업",services:"작업 방식",contact:"프로젝트 제안"},hidden:[]},
    purpose: "브랜드 디자인과 아트 디렉션", summary: "작업의 배경과 결과물을 함께 담은 포트폴리오입니다.",
    hero: `${portraits}/director.webp`, tagline: "브랜드의 목소리를 시각 언어로 옮깁니다.",
    about: "아트 디렉터 이유나입니다.\n작은 물건의 포장부터 브랜드를 경험하는 공간까지 디자인합니다. 만드는 사람과 사용하는 사람의 이야기를 오래 듣는 일로 프로젝트를 시작합니다.",
    headings: {projectsIntro:"브랜드의 첫인상이 만들어지는 세 가지 순간. 패키지, 인쇄물, 공간을 위한 작업을 모았습니다.",servicesIntro:"브랜드를 처음 만나는 자리부터 마지막 제작 감리까지 함께합니다.",careerTitle:"스튜디오의 발자취",aboutTitle: "손에 닿는 디자인", servicesTitle: "전문 분야", servicesKicker: "PRACTICE", projectsTitle: "주요 작업", projectsKicker: "SELECTED WORK", contactTitle: "프로젝트 제안", contactIntro: "만들고 싶은 브랜드와 프로젝트 일정을 들려주세요.", inquiryTitle: "함께할 일을 이야기해요." },
    career: [{ period: "2020 — 현재", title: "유나 스튜디오 대표 · 크리에이티브 디렉터",detail:"라이프스타일 브랜드의 시각 시스템과 전시를 기획하고, 독립 스튜디오를 운영합니다." }, { period: "2016 — 2020", title: "매거진 오브제 · 아트 디렉터",detail:"계간지의 디자인 리뉴얼과 촬영, 인쇄 감리를 담당했습니다." }],
    hours: "", services: [["브랜드 전략", "팀의 이야기를 듣고 브랜드를 설명할 단어를 고릅니다. 고객과 만나는 장면마다 어떤 인상을 남길지 함께 정합니다.","워크숍 · 브랜드 가이드"], ["비주얼 아이덴티티", "로고와 글자, 색을 정하고 패키지와 화면에 적용합니다. 팀이 직접 쓸 수 있는 파일과 사용 예시도 전달합니다.","아이덴티티 · 패키지"], ["아트 디렉션", "캠페인의 첫 이미지부터 매장에 놓일 인쇄물까지, 사진가와 공간 디자이너를 연결해 제작을 이끕니다.","캠페인 · 공간 연출"]],
    photos: [["Form","매일 쓰는 스킨케어 제품을 손으로 구별할 수 있도록 용기별로 종이의 질감과 글자 배치를 달리했습니다.",`${portraits}/director-1.webp`,"2026 · 브랜딩"],["Orbit","서로 다른 여섯 작가의 작업을 한 권에 담았습니다. 펼침면의 여백과 종이를 바꿔 전시장을 걷는 리듬을 만들었습니다.",`${portraits}/director-2.webp`,"2025 · 편집 디자인"],["Surface","텍스타일 브랜드의 첫 매장입니다. 원단 샘플부터 안내 사인까지 색과 소재의 기준을 세웠습니다.",`${portraits}/director-3.webp`,"2024 · 아트 디렉션"]],
  }, 103),
  example({
    extras: extras.trainer,
    slug: "trainer", audience:"클래스·모임", category:"퍼스널 트레이너", name:"Hana Kim", specialty:"Personal Trainer",
    industry:"클래스·교육", region:"서울 · 성수", color:"green", tone:"#19211e", phone:"",
    layout:{top:"motion",middle:"cards",bottom:"banner"}, gallery:"tiles", illustrate:true,
    navigation:{mode:"scroll",order:["services","schedule","about","career","projects","reviews","faq"],hidden:[],
      names:{services:"프로그램",schedule:"수업 일정",projects:"스튜디오",reviews:"수강 후기",faq:"FAQ",contact:"상담 신청"}},
    purpose:"개인 수업과 그룹 클래스", summary:"수업 방식과 가능한 시간을 살펴보고 체험 상담을 신청해 보세요.",
    hero:`${portraits}/trainer.webp`, tagline:"매일을 바꾸는 나만의 운동 습관.",
    about:"성수에서 움직임을 가르치는 트레이너 김하나입니다.\n\n바쁜 하루 중 운동을 넣을 수 있는 시간부터 함께 찾아요. 수업에서는 하나의 동작을 여러 방법으로 연습하고, 혼자 하는 날에도 떠올릴 수 있도록 짧은 기록을 남깁니다.",
    headings:{
      aboutTitle:"내 생활에 맞는 운동",careerTitle:"움직임을 가르쳐 온 시간",
      servicesKicker:"TRAINING",servicesTitle:"나에게 맞는 프로그램",servicesIntro:"일대일 코칭부터 출근 전 소그룹 수업까지, 원하는 리듬으로 시작해 보세요.",
      projectsKicker:"STUDIO",projectsTitle:"성수 스튜디오",projectsIntro:"오전의 빛이 들어오는 트레이닝 공간과 수업에 쓰는 도구들입니다.",
      scheduleTitle:"체험 수업 일정",scheduleIntro:"원하는 날짜를 골라 문의를 남겨주세요. 개별 연락으로 예약을 확정합니다.",
      reviewsTitle:"함께 운동한 사람들",faqTitle:"첫 수업 전 궁금한 점",contactTitle:"체험 상담 신청",
      contactIntro:"관심 있는 프로그램과 가능한 요일, 운동해 본 경험을 간단히 알려주세요.",inquiryTitle:"어떤 운동을 시작하고 싶으세요?",
    },
    career:[
      {period:"2023 — 현재",title:"성수 스튜디오 헤드 트레이너",detail:"일대일 근력 수업과 직장인을 위한 아침 소그룹 수업을 운영합니다."},
      {period:"2019 — 2023",title:"무브먼트 클럽 퍼스널 코치",detail:"첫 운동을 시작하는 회원을 위한 4주 기초 프로그램을 만들었습니다."},
    ],
    hours:"월–금 07:00–21:00 · 토 09:00–15:00",
    services:[
      ["1:1 퍼스널 트레이닝","기본 동작을 확인하고 원하는 목표에 맞춰 주간 운동 계획을 세워요. 수업이 끝나면 오늘의 기록을 공유합니다.","50분 · 개인 수업"],
      ["모닝 모빌리티","출근 전 매트 위에서 하루를 시작해요. 작은 그룹으로 어깨와 골반을 부드럽게 움직이는 연습을 합니다.","40분 · 최대 4인"],
      ["4주 루틴 코칭","집과 헬스장을 오가며 할 수 있는 동작을 고르고 매주 한 번 운동 기록을 보며 다음 주 계획을 다듬어요.","4주 · 주 1회 피드백"],
    ],
    photos:[
      ["프리웨이트 존","무게와 손잡이 크기가 다른 케틀벨을 준비했어요.",`${portraits}/trainer-1.webp`,"Strength"],
      ["매트 클래스","넓게 자리를 잡고 각자의 속도에 맞춰 움직여요.",`${portraits}/trainer-2.webp`,"Mobility"],
      ["루틴 키트","집에서도 수업을 이어 갈 수 있는 작은 도구들.",`${portraits}/trainer-3.webp`,"Routine"],
    ],
    schedule:[
      {id:"44444444-0000-4000-8000-000000000001",title:"토요일 1:1 체험",date:"2027-03-06",until:"",start:"10:00",end:"10:50",place:"서울 성수 스튜디오",detail:"간단한 상담 후 첫 근력 수업을 함께합니다.",url:"",status:"open"},
      {id:"44444444-0000-4000-8000-000000000002",title:"모닝 모빌리티 오픈 클래스",date:"2027-03-10",until:"",start:"07:30",end:"08:10",place:"서울 성수 스튜디오",detail:"매트와 소도구가 준비되어 있습니다. 정원 4명.",url:"",status:"open"},
    ],
  }, 104),
];
export const EXAMPLES: BusinessExample[] = [
  ...SIGNATURES,
  example({
    slug: "portfolio", audience: "개인·창작자", category: "이력서·포트폴리오", name: "김하늘", industry: "이력서·포트폴리오", region: "", color: "navy", tone: "#233c52", phone: "",
    layout: { top: "editorial", middle: "gallery", bottom: "compact" },
    purpose: "나의 경험과 작업을 한곳에, 채용과 협업으로 연결", summary: "자기소개부터 선택한 작업과 역량까지. 이력서에 담을 나만의 한 페이지.",
    hero: "/images/use-cases/creative-work.webp",
    tagline: "일상의 작은 발견을, 기억에 남는 디자인으로.", about: "안녕하세요. 시각 언어로 이야기를 전하는 디자이너 김하늘입니다.\n복잡한 정보를 정리하고, 브랜드의 성격이 느껴지는 이미지와 인쇄물을 만듭니다. 관찰과 기록으로 시작해 오래 쓰이는 디자인을 고민합니다.",
    hours: "협업·채용 제안은 아래 문의로 남겨주세요.", services: [["브랜드 아이덴티티", "작은 브랜드의 방향을 정리하고 로고, 색상, 그래픽으로 연결합니다."], ["편집 디자인", "읽는 순서를 고려해 책과 인쇄물을 구성합니다. 정보가 편하게 전해지는 리듬을 찾습니다."], ["함께 일하는 방식", "리서치, 시안, 피드백을 차근차근 공유하며 팀의 언어를 시각적으로 정리합니다."]],
    photos: [["작은 브랜드의 첫 얼굴","역할 · 브랜드 방향 정리, 패키지와 인쇄물 디자인. 코발트 블루와 단순한 도형으로 여러 매체에서 이어지는 시각 언어를 만들었습니다.","/images/examples-expanded/portfolio-brand.webp"],["읽는 리듬을 만드는 책","역할 · 편집 구성과 지면 디자인. 사진과 여백의 비율을 조절해 천천히 읽고 오래 펼쳐보고 싶은 아트북을 구성했습니다.","/images/examples-expanded/portfolio-book.webp"],["종이 위의 형태 실험","개인 작업 · 색과 도형, 종이의 질감을 관찰한 포스터 시리즈. 작은 조합을 반복하며 서로 다른 분위기를 탐색합니다.","/images/examples-expanded/portfolio-prints.webp"]],
  }, 5),
  example({
    slug: "professional", audience: "전문가", category: "전문가·상담", name: "서윤 세무사", industry: "전문가·상담", region: "서울 · 온라인 상담", color: "green", tone: "#285343",
    layout: { top: "split", middle: "list", bottom: "classic" },
    purpose: "전문 분야를 소개하고, 첫 상담 문의 받기", summary: "블로그와 명함의 링크를 전문 소개와 상담 문의로 이어보세요.",
    hero: "/images/use-cases/professional.webp",
    tagline: "어려운 세금 이야기, 이해할 수 있는 말로.", about: "일의 흐름을 이해하고, 질문을 충분히 듣는 것부터 시작합니다.\n처음 사업을 시작할 때의 궁금증부터 일상적인 세무 관리까지, 상황을 함께 정리하며 필요한 상담 방향을 안내합니다. 상담 일정과 진행 범위는 문의 후 협의합니다.",
    hours: "평일 10:00–18:00 · 사전 일정 협의", services: [["첫 사업 상담", "사업을 준비하며 궁금한 점과 현재 상황을 함께 정리합니다."], ["사업자 세무 관리", "업무와 일정에 맞춰 필요한 세무 관리 범위를 상담합니다."], ["개인 세무 상담", "개별 상황에 대한 상담 가능 여부와 준비할 자료를 안내합니다."]],
    photos: [["차근차근 준비하는 상담","현재 상황과 궁금한 점부터 정리합니다. 첫 상담에 필요한 자료와 진행 방법은 일정 협의 후 안내합니다.","/images/examples-expanded/tax-desk.webp"],["이야기를 듣는 공간","편안한 자리에서 질문을 충분히 나누고, 이해하기 쉬운 말로 다음 단계를 함께 살펴봅니다.","/images/examples-expanded/tax-room.webp"],["소개에서 연결로","명함과 블로그에 홈페이지 주소를 담습니다. 전문 분야를 먼저 확인하고 편한 시간에 문의를 남길 수 있습니다.","/images/use-cases/business-card.webp"]],
  }, 6),
  example({
    slug: "workshop", audience: "클래스·모임", category: "클래스·교육", name: "주말의 작업실", industry: "클래스·교육", region: "서울 · 성수", color: "terracotta", tone: "#a04732", phone: "",
    layout: { top: "cover", middle: "story", bottom: "card" },
    purpose: "수업의 분위기를 보여주고, 참여 문의 받기", summary: "사진 속 즐거움이 참여로 이어지도록. 수업과 일정 안내를 한 페이지에.",
    hero: "/images/use-cases/workshop.webp",
    tagline: "손으로 만드는 시간, 나에게 주는 작은 주말.", about: "처음이어도 괜찮은 작은 종이 공방입니다.\n색을 고르고, 종이를 자르고, 나만의 구성을 만들어봅니다. 완벽한 결과보다 직접 발견하는 즐거움을 함께 나누고 싶어요. 혼자 와도, 친구와 함께 와도 편안한 시간을 준비합니다.",
    hours: "주말 수업 · 날짜와 잔여 자리는 문의해주세요.", services: [["종이 콜라주 클래스", "다양한 색과 질감의 종이로 나만의 작은 작품을 만듭니다. 필요한 재료는 준비해드려요."], ["나만의 아트 카드", "소중한 사람에게 전할 카드를 직접 구성해요. 처음 오신 분도 참여할 수 있습니다."], ["함께하는 소규모 모임", "친구, 동료와 함께 만드는 시간을 기획해요. 인원과 일정은 별도 문의해주세요."]],
    photos: [["내가 만든 작은 아트 카드","종이를 고르고 오려 붙여 한 장의 이야기를 완성합니다. 수업에서 만든 카드는 가져갈 수 있어요.","/images/examples-expanded/workshop-cards.webp"],["도구와 친해지는 시간","작은 롤러로 색을 올리고 질감을 살펴봅니다. 처음 다루는 도구도 천천히 함께 익혀요.","/images/examples-expanded/workshop-tools.webp"],["서로 다른 결과가 모이는 곳","완성한 작업을 함께 감상하며 발견한 점을 나눕니다. 잘 만드는 것보다 자기만의 표현을 찾는 시간입니다.","/images/examples-expanded/workshop-display.webp"]],
  }, 7),
  example({
    slug: "photographer", audience: "개인·창작자", category: "프리랜서·창작자", name: "온유 사진", industry: "프리랜서·창작자", region: "서울 · 전국 협의", color: "charcoal", tone: "#333b3e", phone: "",
    layout: { top: "centered", middle: "gallery", bottom: "banner" },
    purpose: "작업의 분위기를 전하고, 촬영 의뢰 받기", summary: "SNS에서 발견한 사진을 더 깊이 살펴보고 촬영 문의까지 이어지게 해요.",
    hero: "/images/use-cases/photographer.webp",
    tagline: "사람과 공간의 온도를, 사진에 담습니다.", about: "시간이 지나도 그날의 분위기가 떠오르는 사진을 좋아합니다.\n브랜드와 공간, 일상의 순간을 촬영합니다. 어떤 이야기를 남기고 싶은지 먼저 듣고, 장소와 빛에 어울리는 방법을 함께 찾아갑니다.",
    hours: "촬영 일정은 문의 후 협의합니다.", services: [["공간 촬영", "빛과 동선, 공간을 채우는 디테일을 담아요. 매장과 숙소, 작업실 촬영을 상담합니다."], ["브랜드 이미지", "제품과 브랜드의 분위기를 전하는 사진을 함께 기획합니다."], ["일상 기록", "오래 기억하고 싶은 장면을 자연스럽게 남깁니다. 일정과 장소를 알려주세요."]],
    photos: [["만드는 사람의 초상","작업자와 공간의 관계를 기록한 인물 촬영. 익숙한 자리에서 자연스러운 표정과 손의 움직임을 기다립니다.","/images/examples-expanded/photo-portrait.webp"],["빛과 구조 사이","공간 촬영 · 빛이 바뀌는 시간에 맞춰 건축의 선과 재료를 담습니다. 공간의 깊이가 느껴지는 장면을 찾습니다.","/images/examples-expanded/photo-architecture.webp"],["작은 물건의 분위기","제품 촬영 · 유리와 돌, 빛의 관계를 살피며 제품의 성격을 드러냅니다. 기획부터 촬영 방향까지 함께 정합니다.","/images/examples-expanded/photo-product.webp"]],
  }, 8),
  example({
    slug: "lawyer", audience: "전문가", category: "변호사·법률 상담", name: "이도현 변호사", industry: "전문가·상담", region: "서울 · 사전 예약 상담", color: "navy", tone: "#233c52",
    layout: { top: "editorial", middle: "story", bottom: "card" },
    purpose: "업무 분야와 상담 절차를 안내하고, 상담 일정 문의 받기", summary: "전문 분야부터 상담 준비까지 차분하게. 명함과 블로그를 첫 상담으로 연결해요.",
    hero: "/images/examples-expanded/lawyer-hero.webp",
    tagline: "복잡한 상황일수록, 충분히 듣는 것부터.", about: "일상과 사업에서 생긴 고민을 차분하게 정리하는 상담을 지향합니다.\n어떤 일이 있었는지 듣고, 관련 자료와 확인할 점을 함께 살펴봅니다. 진행 가능한 업무 범위와 상담 일정은 문의 후 개별적으로 안내합니다.\n아래 업무 분야는 소개를 위한 예시이며, 구체적인 판단은 개별 상담을 통해 이루어집니다.",
    hours: "평일 10:00–18:00 · 방문 전 일정 예약", services: [["일상의 계약과 분쟁", "계약 내용과 분쟁의 경위를 먼저 확인합니다. 상담에 필요한 자료는 일정 협의 후 안내합니다."], ["사업자를 위한 법률 상담", "사업을 운영하며 발생하는 계약과 거래 관련 질문을 함께 정리합니다. 업무 가능 범위는 사전 문의해주세요."], ["상담 준비와 진행 안내", "문의 접수 → 일정과 범위 협의 → 자료 확인 → 개별 상담 순서로 진행합니다. 최초 문의에는 간단한 상황만 남겨주세요."]],
    photos: [["충분히 듣는 첫 만남", "편안한 자리에서 상황을 이해하고 질문을 정리합니다. 예약한 시간에 차분하게 이야기할 수 있도록 준비합니다.", "/images/examples-expanded/lawyer-consultation.webp"], ["자료를 살피는 시간", "관련 문서와 사실관계를 하나씩 확인합니다. 상담 전 필요한 자료의 종류를 안내받으실 수 있습니다.", "/images/examples-expanded/lawyer-documents.webp"], ["차분하게 이야기하는 공간", "조용한 상담 공간에서 대화에 집중합니다. 방문 상담은 미리 일정을 협의해주세요.", "/images/examples-expanded/lawyer-library.webp"]],
  }, 9),
  example({
    slug: "bookclub", audience: "클래스·모임", category: "독서 모임·커뮤니티", name: "사이의 서재", industry: "모임·커뮤니티", region: "서울 · 망원동", color: "green", tone: "#285343", phone: "",
    layout: { top: "centered", middle: "gallery", bottom: "banner" },
    purpose: "모임의 분위기와 참여 방법을 소개하고, 새로운 멤버 만나기", summary: "책으로 시작해 사람으로 이어지는 모임. 모집 글의 링크에서 분위기와 참여 방법을 확인해요.",
    hero: "/images/examples-expanded/bookclub-hero.webp",
    tagline: "같은 책, 서로 다른 이야기. 함께 읽는 저녁.", about: "혼자 읽을 때 지나쳤던 문장을 다른 사람의 이야기 속에서 다시 만납니다.\n사이의 서재는 책 한 권을 매개로 생각을 나누는 작은 독서 모임입니다. 책을 완벽히 이해하거나 멋진 감상을 준비할 필요는 없어요. 마음에 남은 문장 하나만 가져오세요.\n진행자가 대화를 돕고, 서로의 말에 귀 기울이는 시간을 만듭니다. 처음 참여하시는 분도 환영합니다.",
    hours: "평일 저녁·주말 모임 · 일정은 문의 후 안내", services: [["함께 읽는 한 권", "한 달에 한 권을 천천히 읽고 모입니다. 선정 도서와 다음 모임 일정은 참여 문의 시 안내해요."], ["처음 오는 분을 위한 안내", "모임은 4–6명의 소규모로 진행합니다. 좋아하는 장르와 참여 가능한 시간을 알려주시면 모임을 소개해드려요."], ["기록하고 나누는 시간", "인상 깊은 문장을 적고, 다른 사람의 해석을 들어봅니다. 발표나 평가보다 편안한 대화를 소중히 여깁니다."]],
    photos: [["책과 차가 놓인 자리", "한 문장과 작은 메모에서 대화를 시작합니다. 생각이 정리되지 않아도 함께 이야기하며 발견할 수 있어요.", "/images/examples-expanded/bookclub-table.webp"], ["취향이 머무는 책장", "다양한 분야의 책 사이에서 다음 이야기를 찾습니다. 참여자의 추천도 반갑게 나눠요.", "/images/examples-expanded/bookclub-shelves.webp"], ["당신을 기다리는 한 자리", "다음 모임을 준비한 조용한 공간. 참여 방법과 일정이 궁금하다면 아래에 편하게 남겨주세요.", "/images/examples-expanded/bookclub-meeting.webp"]],
  }, 10),
  example({
    slug: "cafe", audience: "매장·비즈니스", layout: { top: "centered", middle: "cards", bottom: "card" }, category: "카페", name: "모로커피", industry: "카페", region: "서울 · 연남동", color: "brown", tone: "#73513e",
    purpose: "메뉴와 공간을 소개하고, 방문 문의 받기", summary: "시그니처 메뉴부터 영업시간까지, 방문하고 싶은 카페의 첫인상.",
    hero: "/images/examples/cafe.webp",
    tagline: "동네의 하루에, 커피 한 잔의 여유.", about: "창가에 앉아 잠시 쉬어가기 좋은 동네 카페, 모로커피입니다.\n취향에 맞는 커피와 매일 즐기기 좋은 베이커리를 준비합니다. 가볍게 들러 한 잔을 가져가셔도, 느긋하게 머무르셔도 좋아요.",
    hours: "매일 09:00–20:00", services: [["커피", "고소한 에스프레소부터 부드러운 플랫화이트까지. 취향에 맞는 한 잔을 골라보세요."], ["베이커리", "커피와 곁들이기 좋은 크루아상과 오늘의 구움과자를 준비합니다."], ["단체 주문", "여러 잔이 필요한 날에는 미리 연락해주세요. 수량과 준비 시간을 함께 확인해요."]],
    photos: [["플랫화이트와 크루아상","부드러운 커피와 바삭한 한 입으로 시작하는 오후. 대표 메뉴는 매장에서 편하게 물어봐 주세요.","/images/examples/cafe-detail.webp"],["매일의 작은 구움과자","레몬 케이크와 스콘, 마들렌을 커피와 함께 즐겨보세요. 당일 준비된 종류는 조금씩 달라집니다.","/images/examples-expanded/cafe-bakery.webp"],["한 잔에 담는 정성","주문한 순간부터 한 잔을 완성하기까지. 우유의 온도와 질감을 살피며 천천히 준비합니다.","/images/examples-expanded/cafe-bar.webp"]],
  }, 1),
  example({
    slug: "moving", audience: "매장·비즈니스", layout: { top: "split", middle: "list", bottom: "banner" }, category: "이사업체", name: "바른이사", industry: "이사·운송", region: "서울 · 경기", color: "navy", tone: "#233c52",
    purpose: "이사 서비스를 알리고, 견적 상담 받기", summary: "이사 종류와 작업 방식을 보여주고, 전화·카카오톡으로 견적 상담까지.",
    hero: "/images/examples/moving.webp",
    tagline: "새로운 시작까지, 소중한 짐을 안전하게.", about: "짐의 양과 이동 동선부터 차근차근 확인합니다.\n가구와 생활용품을 특성에 맞게 포장하고, 도착지에서의 배치까지 함께 살펴봅니다. 일정과 작업 범위는 상담을 통해 안내드려요.",
    hours: "상담 09:00–18:00", services: [["가정 포장이사", "포장부터 운반, 정리까지. 집 구조와 짐의 양에 맞춰 필요한 작업을 상담합니다."], ["원룸·소형 이사", "혼자 옮기기 어려운 가구와 짐을 새 공간으로 옮겨드려요."], ["사무실 이전", "업무 일정에 맞춰 집기와 물품의 이동 계획을 함께 세웁니다."]],
    photos: [["가구를 위한 보호 포장","운반 전에 가구의 모서리와 표면을 확인하고, 크기와 소재에 맞는 보호재를 사용합니다.","/images/examples/moving-detail.webp"],["움직임까지 생각한 적재","짐의 크기와 무게에 맞춰 배치하고 고정합니다. 이동 중 흔들림을 줄일 수 있도록 순서를 살펴요.","/images/examples-expanded/moving-truck.webp"],["새 공간에서의 마무리","도착 후 배치할 위치를 확인하고 필요한 가구를 정리합니다. 이사 범위와 현장 조건은 사전에 상담합니다.","/images/examples-expanded/moving-finished.webp"]],
  }, 2),
  example({
    slug: "florist", audience: "매장·비즈니스", layout: { top: "cover", middle: "gallery", bottom: "compact" }, category: "꽃집", name: "오후의 꽃", industry: "꽃집", region: "서울 · 망원동", color: "green", tone: "#285343",
    purpose: "꽃과 상품을 보여주고, 주문 상담 받기", summary: "계절의 꽃과 가게 분위기를 전하고, 특별한 날의 주문을 상담해요.",
    hero: "/images/examples/florist.webp",
    tagline: "말로 다 못한 마음, 꽃으로 전해요.", about: "계절의 빛과 색을 담아 꽃을 준비하는 작은 꽃집입니다.\n누군가에게 건네는 선물도, 나를 위한 한 송이도 정성껏 골라드려요. 원하시는 분위기와 날짜를 알려주시면 함께 어울리는 꽃을 찾아봅니다.",
    hours: "화–일 11:00–19:00 · 월요일 휴무", services: [["계절 꽃다발", "그날의 신선한 꽃으로 계절감을 담아드립니다. 선호하는 색을 알려주세요."], ["꽃바구니", "축하와 감사의 마음을 풍성하게 담아요. 용도와 예산에 맞춰 상담합니다."], ["매장 꽃 장식", "공간의 분위기에 맞는 꽃과 크기를 함께 정합니다. 일정은 전화로 문의해주세요."]],
    photos: [["따뜻한 마음을 담은 꽃다발","피치와 코럴 빛의 꽃에 작은 들꽃을 더했어요. 선물하는 마음과 좋아하는 색을 알려주세요.","/images/examples/florist-detail.webp"],["감사의 마음을 담은 바구니","은은한 아이보리와 라벤더 컬러를 풍성하게 엮었습니다. 계절과 입고 상황에 맞춰 어울리는 꽃을 골라요.","/images/examples-expanded/florist-basket.webp"],["공간을 반기는 꽃","매장의 입구와 작은 행사에 어울리는 꽃 장식. 장소의 크기와 분위기, 필요한 날짜를 먼저 나눕니다.","/images/examples-expanded/florist-installation.webp"]],
  }, 3),
  example({
    slug: "interior", audience: "매장·비즈니스", layout: { top: "editorial", middle: "story", bottom: "classic" }, category: "인테리어", name: "온결인테리어", industry: "인테리어", region: "수원 · 용인 · 화성", color: "charcoal", tone: "#333b3e",
    purpose: "시공 사례를 보여주고, 공사 문의 받기", summary: "사진으로 작업의 완성도를 전하고, 원하는 공간에 대한 상담으로 연결해요.",
    hero: "/images/interior-editorial.webp",
    tagline: "우리의 생활에 맞는, 편안한 공간.", about: "매일 사용하는 공간이 조금 더 편안해지도록 살핍니다.\n주거 공간의 부분 인테리어와 보수 작업을 진행하며, 현장 상태와 원하시는 방향을 확인한 뒤 작업 범위와 일정을 안내합니다.",
    hours: "평일 09:00–18:00 · 현장 방문 사전 상담", services: [["주거 공간 리모델링", "생활 방식과 동선에 맞춰 공간의 쓰임을 다시 생각합니다."], ["부분 인테리어", "주방, 욕실, 거실 등 필요한 공간부터 상담할 수 있어요."], ["마감과 보수", "현장 상태를 확인하고 적합한 자재와 작업 범위를 안내합니다."]],
    photos: [["재료에서 시작하는 분위기","실제 생활에서 마주할 색과 질감, 관리 방법을 함께 살펴봅니다. 사진과 다른 실제 재료의 느낌도 확인해요.","/images/craft-materials.webp"],["머무르기 좋은 주방","따뜻한 나무와 밝은 마감으로 정리한 주방 제안. 수납과 작업 동선을 함께 생각한 공간입니다.","/images/examples-expanded/interior-kitchen.webp"],["일상을 편안하게 하는 욕실","차분한 타일과 간결한 수납으로 구성한 욕실 제안. 현장 조건에 맞는 자재와 작업 범위를 상담합니다.","/images/examples-expanded/interior-bathroom.webp"]],
  }, 4),
];
export function getExample(slug: string) { return EXAMPLES.find(item => item.slug === slug); }
