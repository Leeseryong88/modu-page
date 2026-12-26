import { experienceKeys, experiences, type Experience } from "./experience";
import type { BusinessExample } from "./examples";
import { navigationFor, type PageSection } from "./page-model";
import type { SiteImage } from "./schema";

type Scene = [number, string?, string?, string?, string?];
type Edit = {
  focus: string;
  mood: string;
  intro: string;
  menu: string;
  inquiry: string;
  closing?: { aboutTitle: string; inquiryTitle: string; inquiryIntro: string };
  primary: [string, PageSection];
  secondary: [string, PageSection];
  order: PageSection[];
  about: number;
  career?: number;
  schedule?: number;
  services?: [number, number, number];
  projects: Scene[];
};

// 1–9 are synthetic stills made for this collection. 10–12 denote
// the three existing portfolio originals. Each slot is used just once.
export const collection: Record<Experience, Edit> = {
  chef: {
    focus: "프라이빗 다이닝",
    mood: "고급스러운",
    menu: "계절의 다섯 접시",
    intro: "달래가 나오는 날, 흰살생선으로 시작해 차가운 배 한 숟갈로 저녁을 마무리합니다.",
    primary: ["저녁 코스 보기", "projects"],
    secondary: ["다이닝 문의", "contact"],
    inquiry: "다이닝 문의",
    order: ["projects", "services", "about", "career", "reviews", "faq", "contact"],
    about: 1,
    career: 7,
    services: [6, 8, 9],
    projects: [
      [
        10,
        "봄의 흰살생선",
        "달래와 딜 오일을 곁들인 첫 접시",
        "01 · 전채",
        "아침 시장에서 골라 온 달래의 흰 부분은 잘게 썰고 잎은 기름에 우립니다. 접시를 내기 직전에 두 가지를 다시 만나게 합니다.",
      ],
      [2, "숲의 향을 담은 맑은 국물", "따뜻한 버섯 국물을 작은 찻잔에 담습니다.", "02 · 수프"],
      [3, "완두와 생면", "갓 뽑은 넓은 면에 첫 완두콩을 더합니다.", "03 · 파스타"],
      [4, "숯불에 구운 소고기", "천천히 익힌 대파와 고기에서 나온 소스를 곁들입니다.", "04 · 메인"],
      [5, "배와 민트", "얇게 저민 배, 차가운 셔벗, 작은 민트 잎.", "05 · 디저트"],
      [11],
      [12],
    ],
  },
  florist: {
    focus: "꽃 선물과 주문",
    mood: "따뜻한",
    menu: "오늘, 어떤 꽃을 보낼까요?",
    intro: "선물할 사람을 떠올리며 색을 골라 보세요. 계절에 맞춰 비슷한 색감의 꽃으로 엮어 드려요.",
    primary: ["꽃 선물 고르기", "projects"],
    secondary: ["주문 상담", "contact"],
    inquiry: "주문 상담",
    closing: {
      aboutTitle: "꽃을 고르는 마음",
      inquiryTitle: "누구에게 전할 꽃인가요?",
      inquiryIntro: "좋아하는 꽃을 몰라도 괜찮아요. 건네고 싶은 마음부터 들려주세요.",
    },
    order: ["projects", "services", "about", "contact"],
    about: 3,
    services: [1, 8, 4],
    projects: [
      [
        10,
        "피치빛 계절 꽃다발",
        "살구색 장미에 하얀 들꽃을 더했어요.",
        "꽃다발",
        "환한 색을 좋아하는 분에게 추천해요. 원하는 꽃이 있다면 픽업 날짜와 함께 남겨주세요. 같은 계절이어도 그날의 꽃이 조금씩 달라요.",
      ],
      [
        11,
        "라벤더빛 꽃바구니",
        "아이보리와 연보라 꽃을 풍성하게 엮었어요.",
        "꽃바구니",
        "바구니 그대로 책상이나 거실에 놓을 수 있어요. 받는 분의 공간에 맞춰 높이와 폭을 조절해 드려요.",
      ],
      [12, "공간을 반기는 꽃", "작은 행사를 위한 테이블과 입구 장식.", "공간 장식"],
      [5, "보랏빛 스위트피", "작은 종이 포장 안에 라일락을 한 줄기 더했어요."],
      [7, "여린 풀꽃 부케", "아이보리 장미와 들꽃으로 묶은 가벼운 부케."],
      [6, "튤립이 들어온 아침", "물에 담가 한동안 쉬게 한 다음 다듬어요."],
      [2, "겹겹이, 라넌큘러스", "한 송이에서도 여러 빛깔을 만나요."],
      [9, "오후의 창가", "나뭇잎 사이로 스며든 빛이 가게를 채우는 시간."],
    ],
  },
  diver: {
    focus: "프리다이빙 강습",
    mood: "선명한",
    menu: "바다의 장면들",
    intro: "현무암이 보이는 해안부터 푸른 물속까지, 제주에서 만난 풍경입니다.",
    primary: ["강습 일정", "schedule"],
    secondary: ["수중 사진", "projects"],
    inquiry: "강습 문의",
    order: ["schedule", "services", "projects", "about", "career", "reviews", "faq", "contact"],
    about: 4,
    career: 1,
    schedule: 2,
    services: [6, 3, 8],
    projects: [
      [10],
      [11],
      [12],
      [5, "산호 정원", "검은 바위 곁에서 은빛 물고기 떼를 기다렸습니다."],
      [7, "물빛 천장", "수면 위 햇살이 공기 방울을 통과하는 순간."],
      [9, "투어를 마치고", "해가 지기 전 돌아오는 배를 바라봅니다."],
    ],
  },
  director: {
    focus: "브랜드 디자인",
    mood: "미니멀",
    menu: "브랜드를 만드는 장면들",
    intro: "첫 스케치부터 진열대 위의 물건까지. 작업을 열면 선택한 소재와 제작 과정을 볼 수 있습니다.",
    primary: ["프로젝트 보기", "projects"],
    secondary: ["협업 제안", "contact"],
    inquiry: "프로젝트 제안",
    order: ["projects", "about", "services", "career", "faq", "reviews", "contact"],
    about: 1,
    career: 5,
    services: [6, 2, 9],
    projects: [
      [
        10,
        undefined,
        undefined,
        undefined,
        "같은 크기의 용기를 쓰는 스킨케어 시리즈입니다. 눈을 감고도 구별할 수 있도록 종이 골의 방향과 캡의 표면을 달리한 뒤, 진열했을 때 하나의 선으로 이어지도록 높이를 맞췄습니다.",
      ],
      [7, "Form · 포장 설계", "골이 있는 종이 한 장으로 두 용기를 나눕니다.", "제작 과정"],
      [
        11,
        undefined,
        undefined,
        undefined,
        "작가 여섯 명의 이미지가 서로 간섭하지 않도록 작품 사이에 얇은 여백지를 넣었습니다. 펼침면마다 달라지는 종이의 두께도 전시 순서를 따릅니다.",
      ],
      [8, "Orbit · 실 제본", "책등을 드러내어 가운데 면까지 활짝 열리게 했습니다.", "인쇄 감리"],
      [12],
      [4, "빛을 거르는 천", "원단을 통과하는 빛이 동선을 따라 바뀝니다.", "공간 연출"],
      [3, "Blue Hour", "한 면에는 하늘을, 맞은편에는 그늘을 담았습니다.", "편집 디자인"],
    ],
  },
  trainer: {
    focus: "퍼스널 트레이닝",
    mood: "선명한",
    menu: "우리의 운동 공간",
    intro: "수업을 마치고 혼자 운동하는 날까지 생각하며 도구와 동선을 골랐어요.",
    primary: ["프로그램 고르기", "services"],
    secondary: ["체험 일정", "schedule"],
    inquiry: "체험 상담",
    order: ["services", "schedule", "about", "projects", "reviews", "career", "faq", "contact"],
    about: 4,
    career: 5,
    schedule: 6,
    services: [1, 2, 3],
    projects: [
      [10],
      [11],
      [12],
      [7, "무게를 고르는 시간", "나에게 맞는 무게를 기록하고 다음 수업에서 확인해요."],
      [8, "트랙 위의 첫걸음", "일주일에 하루, 운동장으로 나갑니다."],
      [9, "회복 루틴", "작은 도구를 활용해 하루를 마무리해요."],
    ],
  },
  cafe: {
    focus: "카페와 베이커리",
    mood: "따뜻한",
    menu: "모로의 하루",
    intro: "아침에는 창가에, 해가 기울면 긴 테이블에 빛이 들어요. 커피와 함께 드실 빵도 골라 보세요.",
    primary: ["메뉴 보기", "services"],
    secondary: ["방문 문의", "contact"],
    inquiry: "방문 문의",
    closing: {
      aboutTitle: "모로의 아침",
      inquiryTitle: "방문과 포장 주문",
      inquiryIntro: "일행과 함께 오시거나 여러 잔을 포장하실 때 미리 문의해 주세요.",
    },
    order: ["services", "projects", "about", "contact"],
    about: 4,
    projects: [
      [10],
      [5, "햇살이 드는 한 자리", "혼자 오는 날을 위한 창가 자리."],
      [1, "플랫화이트", "얇고 부드러운 우유 거품과 고소한 에스프레소.", "커피"],
      [6, "아이스 라테", "얼음과 우유에 진한 에스프레소를 더합니다.", "커피"],
      [2, "레몬 케이크", "껍질까지 곱게 갈아 올린 상큼한 한 조각.", "베이커리"],
      [7, "크루아상", "겹겹이 접은 반죽을 매일 아침 오븐에 넣습니다.", "베이커리"],
      [11],
      [3, "함께 마시는 커피", "여러 잔은 수량과 방문 시간을 미리 남겨주세요.", "단체 주문"],
      [8, "로스팅 노트", "견과류처럼 고소한 끝맛의 하우스 블렌드."],
      [12],
      [9, "저녁이 오면", "거리에서 바라본 모로커피."],
    ],
  },
  photographer: {
    focus: "사진 포트폴리오",
    mood: "미니멀",
    menu: "장면의 온도",
    intro: "한 장씩 옆으로 넘겨 보세요. 사진을 열면 그 장면에 얽힌 이야기를 읽을 수 있습니다.",
    primary: ["사진전 보기", "projects"],
    secondary: ["촬영 의뢰", "contact"],
    inquiry: "촬영 문의",
    closing: {
      aboutTitle: "카메라 뒤에서",
      inquiryTitle: "어떤 장면을 남길까요?",
      inquiryIntro: "마음에 든 사진을 골라 주시면 그 사진의 빛과 분위기부터 이야기할 수 있어요.",
    },
    order: ["projects", "about", "services", "contact"],
    about: 4,
    services: [1, 2, 6],
    projects: [
      [10],
      [7, "손끝에 남은 흙", "물레가 멈추기 직전, 손끝에 닿는 질감을 담았습니다.", "사람"],
      [11],
      [8, "빛이 걷는 계단", "가장 늦게까지 햇빛이 남는 계단.", "공간"],
      [12],
      [9, "향과 빛", "얇은 천 위의 배와 유리병.", "제품"],
      [3, "물레 앞에서", "자연스러운 표정을 기다리며 작업을 지켜봤습니다.", "사람"],
      [5, "종이에 남은 장면", "작은 인화전의 마지막 날.", "전시"],
    ],
  },
  interior: {
    focus: "주거 인테리어",
    mood: "고급스러운",
    menu: "생활이 바뀐 공간",
    intro: "창의 위치는 그대로 두고 동선과 빛을 바꿨습니다. 첫 사진을 열어 시공 전후를 비교해 보세요.",
    primary: ["시공 전후 보기", "projects"],
    secondary: ["견적 문의", "contact"],
    inquiry: "견적 문의",
    closing: {
      aboutTitle: "공간을 설계하는 방식",
      inquiryTitle: "시공 범위와 견적 상담",
      inquiryIntro: "집 전체를 고칠지, 한 공간부터 손볼지 고민하고 계셔도 좋습니다.",
    },
    order: ["projects", "services", "about", "contact"],
    about: 4,
    services: [1, 2, 3],
    projects: [
      [
        6,
        "빛을 들인 다이닝",
        "창을 가리지 않는 낮은 식탁과 둥근 조명으로 저녁 자리를 만들었습니다.",
        "시공 후",
        "비워 두었던 방에 가족이 모이는 자리를 만들었습니다. 창가에 낮은 식탁을 두고, 바닥은 반사광이 적은 참나무로 마감했습니다. 천장 한가운데 있던 조명은 식탁 위로 옮겼습니다.",
      ],
      [
        5,
        "공사 전의 빈방",
        "낡은 마루와 천장 중앙의 조명. 창 아래 자리를 어떻게 쓸지 고민하던 공간입니다.",
        "시공 전",
      ],
      [11],
      [7, "침대 머리맡", "침대 폭에 맞춰 조명과 선반을 벽에 붙였습니다.", "침실"],
      [8, "현관에서 거실까지", "손잡이가 드러나지 않는 수납장으로 길을 넓혔습니다.", "현관"],
      [12],
      [9, "작은 욕실의 재료", "빛에 따라 달라지는 타일과 무광 수전의 조합.", "마감"],
      [10],
    ],
  },
};

export function showcaseExample(example: BusinessExample): BusinessExample {
  const key = experienceKeys.find((k) => k === example.slug);
  if (!key) return example;
  const edit = collection[key];
  const c = structuredClone(example.content);
  const imageSources = { ...example.imageSources };
  const base = experienceKeys.indexOf(key) + 1;
  const id = (n: number) => "024b6164-1215-4a27-8350-" + String(base * 100 + n).padStart(12, "0");
  const photo = (index: number): SiteImage => {
    const imageId = id(index);
    imageSources[imageId] = "/images/showcase/" + key + "-" + index + ".webp";
    if (key === "interior" && (index === 5 || index === 6)) return { id: imageId, width: 1254, height: 625 };
    return { id: imageId, width: 400, height: 400 };
  };
  c.experience = key;
  c.illustrate = false;
  c.subtleMotion = true;
  c.sectionPhotos = {
    about: photo(edit.about),
    ...(edit.career && { career: photo(edit.career) }),
    ...(edit.schedule && { schedule: photo(edit.schedule) }),
  };
  c.services = c.services.map((s, i) => ({ ...s, image: edit.services ? photo(edit.services[i]) : null }));
  const original = c.projects;
  c.projects = edit.projects.map(([n, title, description, meta, story]) => {
    const old = original[n - 10];
    const image = old?.image;
    const smaller =
      image && /^\/images\/examples-expanded\/(?:cafe|interior|photo|florist)-/.test(imageSources[image.id]);
    return {
      id: id(50 + n),
      title: title ?? old.title,
      description: description ?? old.description,
      image: image ? (smaller ? { ...image, width: 1440, height: 960 } : image) : photo(n),
      ...((meta ?? old?.meta) && { meta: meta ?? old.meta }),
      ...(story && { story }),
    };
  });
  if (key === "photographer" && c.hero) {
    c.hero = { ...c.hero, width: 1440, height: 960 };
    c.specialty = "인물 · 공간 사진";
  }
  if (key === "interior") c.projects[0].beforeId = c.projects[1].id;
  if (key === "cafe") {
    c.services = [
      {
        ...c.services[0],
        title: "플랫화이트",
        meta: "5,000원",
        description: "고소한 원두와 부드러운 우유가 어우러지는 작은 한 잔.",
      },
      {
        ...c.services[1],
        title: "레몬 케이크",
        meta: "5,500원",
        description: "갓 짜낸 레몬즙과 얇은 아이싱으로 마무리합니다.",
      },
      {
        ...c.services[2],
        title: "크루아상",
        meta: "4,000원",
        description: "가장자리는 바삭하고 속은 촉촉한 버터 크루아상.",
      },
    ];
    c.serviceLayout = "rows";
  }
  if (key === "florist") {
    c.services[2].description = "장식할 공간의 크기와 날짜를 문의 양식에 남겨 주세요.";
    c.projects[2].story =
      "작은 꽃병을 여럿 사용해 마주 앉은 분들의 시선이 닿도록 낮게 꽂아요. 공간 사진이나 테이블 크기를 알려주시면 어울리는 구성을 함께 찾아드려요.";
  }
  if (key === "diver")
    c.headings = {
      ...c.headings,
      scheduleIntro: "처음이라면 입문반을 골라 주세요. 바다 수업은 기상에 따라 달라질 수 있어요.",
    };
  c.headings = {
    ...c.headings,
    ...edit.closing,
    projectsTitle: edit.menu,
    projectsIntro: edit.intro,
    ...(key === "cafe" && { servicesTitle: "오늘의 메뉴", servicesKicker: "MENU" }),
    ...(key === "chef" && { projectsKicker: "SEASONAL TABLE" }),
    ...(key === "florist" && { projectsKicker: "FLOWERS" }),
    ...(key === "interior" && { projectsKicker: "SPACES" }),
  };
  const nav = navigationFor(c);
  const names = { ...nav.names, contact: edit.inquiry };
  if (key === "chef") {
    names.projects = "저녁 코스";
    names.services = "다이닝과 수업";
  }
  if (key === "florist") {
    names.projects = "꽃 선물";
    names.services = "주문 안내";
  }
  if (key === "cafe") names.services = "메뉴";
  c.navigation = {
    ...nav,
    names,
    order: [...edit.order, ...nav.order.filter((k) => !edit.order.includes(k as PageSection))],
  };
  c.actions = [edit.primary, edit.secondary].map(([label, target]) => ({ label, target }));
  return {
    ...example,
    category: experiences[key].label,
    imageSources,
    content: c,
    summary: edit.intro,
    purpose: edit.focus,
  };
}
