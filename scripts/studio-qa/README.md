# 제작 도구와 공개 화면 검증

이 폴더의 Playwright, axe와 Lighthouse는 앱과 분리된 검증 도구다. Next.js 서버와 브라우저 검사는 127.0.0.1에서 실행한다. Google 로그인은 Auth 에뮬레이터 팝업에서만 가상 계정을 선택한다. 실제 Firebase 프로젝트, 기존 고객 계정, 배포용 환경 파일이 필요하지 않다.

## 통합 편집기 전체 제작 검사

새 제작 흐름은 저장소 루트에서 아래 명령으로 검사한다. Node.js 24, JDK 21, 시스템 Chromium 또는 Edge에서 실행한다. 두 번째 설치는 별도 잠금 파일을 사용한다.

```sh
npm ci
npm ci --prefix scripts/studio-qa --ignore-scripts --no-audit --no-fund
npm run test:editor
```

기본 Firestore 포트 8080이 예약된 클라우드에서는 마지막 명령으로 `npm run test:editor -- --cloud`를 사용한다. 이 경우 Firestore는 8180을 사용한다. Auth 9099, Storage 9199, 앱 3487을 포함해 시작 전에 해당 포트가 비어 있어야 한다. 다른 에뮬레이터를 미리 실행하지 않는다. 최초 실행 시 Firebase CLI가 해당 버전에 맞는 런타임을 내려받을 수 있어야 한다.

도구는 데모 빌드 후 일회용 에뮬레이터와 앱을 시작한다. Firebase Storage 에뮬레이터가 여러 실행에서 같은 임시 폴더를 사용하지 않도록 실행마다 별도 경로를 할당하고 종료할 때 정리한다. 각 브라우저 문맥의 외부 요청을 막고 매번 다른 계정을 사용한다. 생성한 데이터를 삭제하고 끝에 인증 계정, 문서, 사진의 잔여 여부를 별도로 확인한다. 실패한 모음이 있으면 종료 코드는 0이 아니다. 결과 파일과 캡처는 저장소에 올라가지 않는 `.local/modu-qa/editor/`에 생긴다. 일부러 연결을 끊는 안전성 검사에는 브라우저의 네트워크 오류가 포함된다.

- `editor-network.mjs`는 임시 로컬 포트를 하나 더 열어 허용하지 않은 요청이 도착하지 않는지 검사한다. 모의 응답은 한 번만 전달되어야 하며 같은 주소로 다른 요청을 보냈을 때 차단이 유지돼야 한다. 390px와 1440px에서 일회용 응답 32건씩과 동시에 나가는 정상 요청도 확인한다.
- `editor-redesign.mjs`는 예시, 업종, 등록 직업명, 직접 입력의 독립 제작을 담당한다.
- `editor-slides.mjs`는 표지와 메뉴 이름, 실제 축소본과 명칭 사이의 연결선 양 끝, 마우스·터치로 순서 변경, 사이에 슬라이드 추가, 본문 직접 입력, 목록의 배치 아이콘 유무와 다른 슬라이드의 배치 미리보기, 취소 시 편집 위치 보존, 디자인과 배치의 취소·적용·실행 취소·새로고침을 검사한다. 비교 모달을 열어 둔 채 저장된 초안도 대조한다.
- `editor-reorder.mjs`는 12개 영역을 가진 프리다이빙 홈페이지에서 목록 끝까지 자동 스크롤, 손잡이·축소본 이동 취소, 키보드와 드래그로 연속 재배치, 새로고침 후 저장 결과를 확인한다. 화면에 보이는 항목과 가운데에서 편집하는 슬라이드를 다르게 두고 검사한다.
- `editor-slide-types.mjs`는 320px와 1440px에서 추가 가능한 유형 8개를 각각 선택한다. 빈 슬라이드와 항목을 채운 뒤 도구 구성이 적절한지 확인하고 입력·사진·저장을 점검한다.
- `editor-calendar.mjs`는 추가 위치 선택 전후의 행 좌표, 이동하는 삽입선 한 개, 빈 달력 추가, 날짜를 눌러 일정 저장, 복구와 중복 방지, 삭제 확정 후 재추가를 점검한다. 기존 일정의 기본 표시와 공개본을 대조한다.
- `editor-permanent.mjs`는 이름 편집창이 한 줄인지, 취소선이 있는 이름을 눌러도 복구되지 않는지 확인한다. 톱니바퀴에서 닫기, 한 건만 완전 삭제, 저장 실패 후 재시도, 다른 슬라이드 복구, 실행 취소와 새로고침을 검사한다.
- `editor-cover.mjs`는 전체 디자인을 유지한 채 표지 한 장의 배치만 바꾼다. 메뉴, 본문, 하단의 글꼴, 색상, 크기와 간격을 비교하고 전체 디자인의 적용 취소와 복원을 검사한다. 별도의 비로그인 브라우저로 로컬 공개본을 열어 8개 너비를 확인한다.
- `editor-removal.mjs`는 축소본에서 이동, 영역 삭제와 복구, 자동 저장·새로고침, 저장 실패와 최종 확정을 8개 너비에서 검사한다.
- `editor-delayed-save.mjs`는 자동 저장 요청을 보류하고 그 사이에 삭제 내용을 열어 확인하되, 응답이 올 때까지 최종 저장이 겹치지 않는지 확인한다.
- `editor-save-press.mjs`는 삭제 확인을 취소하고 자동 저장이 이어지는지 검증한다. 다시 입력한 뒤 확인 버튼을 1.2초간 누르고 있는 동안 버튼을 비활성화하는 요청이 없는지, 놓은 뒤 삭제가 한 번만 저장됐는지 확인한다.
- `editor-free.mjs`는 마우스와 터치로 사진과 글상자를 놓고 이동·크기 변경·실행 취소·서식·복제·교체 후 새로고침하고 에뮬레이터 공개본을 다시 8개 너비에서 확인한다.
- `editor-objects.mjs`는 겹친 글상자 선택, 다른 슬라이드로 이동, 직접 선택, 복제와 새로고침을 확인한다. PC에서는 키보드로 복사·붙여넣기를 하고 현재 탭에서 발급한 복사 정보, 외부의 임의 식별자, 일반 글과 사진 붙여넣기를 구분한다.
- `editor-free-resize.mjs`는 긴 상호를 입력한 뒤 사진 보관함, 도구 막대, 서식 패널이 실제 작업 화면을 가리지 않는지 38개 너비와 가로 화면 8개에서 측정한다.
- `editor-drop.mjs`는 보관함 사진을 실제로 끌어 놓고 파일을 사진 칸·빈 위치·갤러리로 가져올 때의 동작과 등록 실패 후 재시도를 검사한다.
- `editor-pricing.mjs`는 홈, 요금표, 약관, 구독 관리에서 새 월 요금을 확인한다. 이전 결제와 새 결제는 각 회차의 실제 금액으로 환불액을 표시하는지 확인한다.
- `editor-billing.mjs`는 구독 조회 값을 로컬 시나리오에 맞춰 구성한다. 결제 요청과 외부 스크립트 응답을 테스트 코드로 대체해 실제 카드 정보나 청구 없이 무료·재구독·취소·계정 제한·카드 등록·승인 대기·실패와 재시도를 확인한다.
- `editor-direct.mjs`는 프리다이빙을 홈에서 선택할 때 Google 인증·동의 전 쓰기 금지, 예시 확인창 없는 진입, 주소 붙여넣기와 재선택 시 초안 보호, 오류 후 재시도를 검사한다.
- `editor-home-delete.mjs`는 로컬 초안·공개본 삭제와 다른 탭에서 수정한 초안 보호, 사진 정리와 구독 유지를 확인한다.
- `editor-entry.mjs`는 모든 예시를 8개 폭에서 읽고, 홈·목록·북마크에서 가입 또는 기존 초안 유지까지 검사한다.
- `editor-visitor.mjs`는 에뮬레이터에서만 공개한 사이트에서 한 페이지 내 메뉴 이동과 갤러리, 미리보기 전송 차단과 소유자 문의함을 확인한다.
- `editor-dashboard.mjs`는 로그인 후 첫 화면의 관리 링크가 하나인지 확인하고, 실제 내 사이트로 이동해서 초안·편집·공개·공유·설정을 검사한다.
- `editor-operations.mjs`는 로컬 운영자와 일반 회원의 메뉴, 권한, 대기 건수와 관리 기능을 검사한다. 목록은 고정된 테스트 응답을 사용한다. 실제 운영 API의 회원·신고·견적·환불 동작은 `operations.mjs`에서 별도로 확인한다.
- `editor-support.mjs`는 서로 독립된 회원·운영자 브라우저로 고객센터 접수, 운영자 권한, 답변, 읽음 처리와 재접속을 검사한다. 390px에서는 접수 후 응답만 유실시켜 같은 ID로 재시도한다. 회원별 문의 색인과 본문을 모두 정리한다. 이 검사와 운영 관리 검사는 같은 로컬 운영자 UID를 사용하므로 순서대로 실행한다.
- `editor-inquiry.mjs`는 편집기와 미리보기에서 방문자 양식이 보이는지, 입력·선택·제출을 막으면서 제목과 접수 설정은 수정할 수 있는지 검사한다.
- `editor-schedule-access.mjs`는 달력이 없는 공개·비공개 사이트의 두 관리 탭과 추가 안내, 비공개 작성, 한 달력에서 공유·예약 일정 병행, 공개본과 초안 비교, 기간 만료 후 복제를 검사한다.
- `editor-bookings.mjs`는 편집기에서 예약용 달력을 추가하고 비공개 예약 일정 생성·미리보기·재진입 후 공개한다. 방문자 신청, 만석, 잔여 인원 갱신, 확정·메모·취소·재접수와 삭제를 검사한다.
- 로컬 에뮬레이터와 검사 서버에서 `node scripts/studio-qa/editor-site-ideas.mjs`를 실행한다. 특정 너비만 검사하려면 뒤에 `320 390 1440`처럼 숫자를 나열한다. 첫 사진은 눌러도 바뀌지 않아야 하고 아래 세 사진은 같은 페이지에서 읽기 전용 예시를 열어야 한다. QR은 캡처한 픽셀을 jsQR로 판독하고 외부 주소를 호출하지 않는다. 모달 안의 공방 잔여 인원, 실제 신청 차단, 전체 화면, 닫은 뒤 스크롤과 초점 복귀를 확인한다. 390px와 1440px에서는 로그인한 사용자의 기존 초안과 저장 번호도 비교한다.
- `editor-making.mjs`는 홈 제작 시연에서 단계 선택, 재생·일시 정지, 스크롤 이탈, 동작 줄이기, 영상 실패 시 대체 화면과 실제 카페 시작 경로를 확인한다. `landing.mjs`는 홈과 자주 묻는 질문, 키보드 탐색과 실제 예시 시작을 다룬다.
- `editor-schedule.mjs`는 기존 공개본과 다른 초안을 유지하며 미검토 예시 일정 공개 차단, 새 일정 생성과 검색, 복제, 한 건만 공개·수정·삭제하는 흐름을 확인한다.
- `editor-publication.mjs`는 예시와 업종 74개를 별도 소유자로 공개한 뒤, 비로그인 브라우저로 실제 공개 페이지를 열어 8개 너비의 메뉴, 제목, 사진과 수신 주소를 확인한다. 공개에 사용하는 곳은 로컬 에뮬레이터다.
- `editor-safety.mjs`는 비로그인과 기존 버전, 교체·복원, 연결 중단, 사진 재시도, 항목 순서·추가·삭제, 슬라이드 이동과 저장 충돌을 재현한다. Google 로그인 검사도 외부 접속 없이 수행한다. 이때 `editor-popup.mjs`가 에뮬레이터와 브라우저 간 창 통신을 대신한다. 실제 Google 계정이나 운영용 OAuth 설정은 검증하지 않는다.
- `editor-receipt.mjs`는 서버에 저장한 뒤 응답만 유실시키고, 그사이에 추가한 내용과 인터넷이 끊긴 채 창을 닫고 다시 열었을 때의 복구를 확인한다.
- `editor-compare.mjs`는 기존 초안의 파일 내려받기 버튼이 없는지, 자신의 글과 사진으로 다른 디자인 비교, 취소, 적용, 실행 취소, 다시 실행, 재개를 8개 너비에서 확인한다.
- `editor-versions.mjs`는 편집기의 현재 상태 저장, 자동 저장 도중 재입력, 중복 방지, 대시보드에서 미리보기와 복원·삭제 취소 및 확정, 초안과 이전 버전의 실제 보관 상태를 확인한다.
- `editor-sns.mjs`는 관리 메뉴로 이동해 공유 제목, 설명, 보관함, 업로드 실패·재시도, 구도 조절, 네 가지 미리보기, 동시 수정, 응답 유실과 초기화를 검사한다. 다른 초안 필드와 공개 상태를 대조한다. 공개본과의 비교를 열고 업데이트를 눌렀을 때만 로컬에 발행한 페이지의 공유 제목, 설명, JPEG가 바뀌는지 확인한다.
- `editor-publication-modal.mjs`는 상단과 왼쪽에서 같은 공개 창을 열고, 예시를 수정하지 않고 한 번만 동의해 로컬에 공개한다. 방문자 화면의 예시 표시와 연결 차단, 원본 초안 보존을 대조한다.
- `editor-gallery.mjs`는 사진작가의 여러 장 동시 업로드와 초과분 보관, 순서·제목·설명 변경, 미리보기의 사진 더 보기와 복원을 확인한다.
- `editor-keyboard.mjs`는 Enter와 Space로 슬라이드를 고르고 이름을 수정하고, Alt와 화살표로 순서를 바꾸고 FAQ 슬라이드를 넣어 질문을 쓴다. 초점 이동과 서버에 저장된 결과를 확인한다.
- `editor-rotation.mjs`는 가로로 돌렸을 때의 화면 7개, 도구를 접고 펴는 동작, 사진 보관함과 문구 수정, 저장 전 새로고침 후 다른 브라우저에서 이어지는 편집 위치를 검사한다.
- `editor-stability.mjs`는 `QA_SHOW_SCROLLBARS=1`로 Chromium의 스크롤 막대를 켜고 달력과 대표 화면이 창 높이에 꼭 맞을 때 연속 24프레임의 배율, 캔버스와 달력 크기, 가로 넘침, ResizeObserver 오류를 검사한다. 창이 낮을 때에는 일정 추가 버튼까지 스크롤하고, 창이 높아져도 여백이 그대로인지 확인한다. 또한 전체 미리보기에서 실제 기기 크기로 돌아왔을 때의 배율과 방문자 화면의 가용 폭을 대조한다. 전체 검사에서 이 항목만 막대 표시 옵션을 켠다.
- `editor-resize.mjs`는 긴 상호와 메뉴를 사용하는 프리다이빙 예시를 편집하면서 33개 너비의 섹션·미리보기·도구 경계를 점검한다.
- `editor-touch.mjs`, `editor-parity.mjs`, `editor-accessibility.mjs`, `editor-evidence.mjs`는 터치, 원본 비교, 접근성, 화면 기록과 긴 이름을 점검한다.
- `QA_FIREFOX`에 설치한 Firefox 실행 파일 경로를 지정하면 `editor-firefox.mjs`에서 카페 가입·제작, 사진 교체, 복원과 8개 너비의 편집·미리보기를 추가로 확인한다. 기본 Playwright 제작 건수에는 포함하지 않는다.
- WebKitGTK가 설치되어 있다면 별도 터미널에서 `WebKitWebDriver --host=127.0.0.1 --port=4409`를 실행하고 `QA_WEBKIT=1`을 지정한다. MiniBrowser가 접속할 수 있는 그래픽 세션과 `public/images/industries/wedding-2.webp`에 대한 읽기 권한이 필요하다. `editor-webkit.mjs`가 로컬의 꽃집 예시로 가입·편집·사진 교체·재개를 진행한다. 창의 최소 폭을 피하기 위해 편집과 미리보기 문서를 같은 출처의 프레임에 열어 각 너비와 높이를 직접 확인한다. 실제 iOS Safari 기기 검사가 아니다.
- 두 보조 브라우저에서 편집과 미리보기를 마치면 로그인한 상태로 ‘활용 사례’를 연다. 8개 너비에서 `editor-idea-layout.mjs`로 네 장면의 순서, 이미지 로딩, 제목 배치와 첫 사진의 무반응을 검사한다. 나머지 세 사진의 모달을 열어 해당 예시가 뜨는지, 공방 예약이 차단되는지, 닫으면 초점이 돌아오는지도 확인한다.
- `editor-cleanup.mjs`는 검사용 사진의 삭제 요청 또는 응답이 사라졌을 때 같은 파일만 다시 확인한다. 연결 오류가 계속되거나 권한이 거부되면 성공으로 처리하지 않는다. 네 가지 오류를 에뮬레이터의 일회용 계정에서 재현한다.
- `editor-empty.mjs`는 빈 에뮬레이터 상태를 확인한다.
- `editor-report.mjs`는 카탈로그와 제작·화면 비교·공개 결과를 다시 대조하고 시작 경로의 빌드 파일 목록에 원본 자료가 포함됐는지 확인한다. 모든 검사 통과 후 해당 실행의 `-results.csv`와 `-templates.csv` 파일을 만든다. 열기 시간은 브라우저가 시작 요청을 보낸 시점부터 전체 구성의 대표 화면을 누를 수 있는 시점까지 측정한다. 실행 환경과 동시에 실행하는 시나리오 수에 따라 달라지며 운영 사이트 측정값이 아니다.

### 기존 공개 홈페이지 비교

제작 표시를 영어로 바꾸면서 로고가 추가됐다. 하단 링크, 이름, 로고의 실제 표시와 영역 경계를 확인한다. 하단 높이가 바뀐 경우에만 복사본에 예전 문구를 넣어 이전 높이와 일치하는지 추가 검사한다. 실제 높이 차이는 `creditHeightChange`에 따로 기록한다. 다른 요소와 하단의 위치·폭·서체·색상은 원래 기준을 유지한다.

`editor-compatibility.mjs`는 기준 버전의 HTTP API로 로컬 가입과 동의, 초안 생성과 공개를 마친 뒤 같은 에뮬레이터의 홈페이지를 두 빌드에서 직접 읽는다. 기존 14종, 여러 페이지형 2종, 이전 질문 화면에서 사진을 등록하지 않은 유형 2종을 다룬다. 같은 방문자 화면에서 측정한 뒤 새 편집기로 로그인하여 한 줄만 고친다. 주소·이용 기간·공개본과 나머지 초안이 유지되어야 한다. 이들은 신규 제작 건수에서 제외한다.

비교 검사를 포함하려면 깨끗한 별도 디렉터리에 기준 버전을 풀고 의존성을 설치한다. 아래 예시는 Linux와 클라우드용이다. `serve.mjs`의 경로는 현재 저장소에서 가져와 두 빌드가 같은 데모 포트와 설정을 사용하게 한다.

```sh
runner="$PWD/scripts/studio-qa/serve.mjs"
old=$(mktemp -d)
git archive e835bcc38dffc345f437bd0c8ab29bed03c89c3d | tar -x -C "$old"
cd "$old"
npm ci --no-audit --no-fund
export MODU_CLOUD_EMULATORS=1 LOCAL_APP_PORT=3489 PORT=3489
node "$runner" build && node "$runner" start
```

별도 터미널에서 현재 저장소 루트의 `QA_BASELINE=1 npm run test:editor -- --cloud`를 실행한다. 기준 빌드는 직접 중지한다. Firestore 기본 포트를 쓰는 환경에서는 두 터미널에서 클라우드 옵션을 모두 뺀다.

긴 비교 검사를 편집 검사와 동시에 수행할 수 있는 환경에서는 `QA_PARALLEL_COMPARE=1`을 추가한다. 별도 브라우저와 계정으로 예시·구버전 비교를 진행하고 양쪽이 모두 끝나면 로컬 공개를 시작한다. 동시 실행 여부는 열기 시간 측정값에 영향을 준다. 검사가 실패하더라도 나머지 검사를 진행하고, 실패가 한 건이라도 있으면 일괄 실행은 실패로 끝난다.

### 기존 기능과의 연결

독립 제작과 별도로 실행하는 검사에는 새로 띄운 데모 에뮬레이터를 사용한다. 아래 주소 검사와 `operations.mjs`가 해당한다. 운영자 검사는 직접 접수한 견적 두 건의 상태 변화를 대조한다. `test:http`는 다른 견적을 한 건 만들기 때문에 두 검사는 각자 비어 있는 환경에서 실행한다. 에뮬레이터의 데이터를 내보내지 않고 종료한다. 운영 관리 검사는 데모 관리자를 설정한 데모 서버에서 실행한다. 사용자 주소 검사에는 도메인 옵션으로 따로 빌드한 서버를 사용한다. 두 종류의 서버를 같은 출력 디렉터리에서 동시에 빌드하지 않는다. 기본 앱에 실제 계정이나 운영용 설정을 넣어 검사하지 않는다.

아래의 이전 검증 기록 중 사전 질문과 빠른 시작을 사용하는 작업은 구버전 전용이다. 현재 홈페이지의 제작 회차는 위 도구의 독립 제작 결과만 집계한다. 자세한 기준과 측정 결과는 [검증 기록](../../docs/editor-redesign/TEST_LOG.md)에서 확인한다.

## 준비

Windows와 PowerShell 7, Node 20.20.2, Firebase 에뮬레이터용 JDK와 Edge를 사용했다. 아래 명령은 별도 표시가 없으면 저장소 루트에서 실행한다. 도구를 설치할 때는 검증 폴더로 이동한 뒤 잠금 파일 그대로 설치한다. 루트에서 다른 폴더를 대상으로 npm install을 실행하면 현재 프로젝트를 로컬 의존성으로 추가하는 npm 버전이 있다.

```powershell
npm ci
Push-Location scripts/studio-qa
npm ci --ignore-scripts --no-audit --no-fund
npx playwright install firefox webkit
Pop-Location
npm run emulators
```

이 창을 열어 둔다. demo-woori의 Auth 9099, Firestore 8080, Storage 9199를 사용한다. 포트가 이미 사용 중이라면 본인의 동일한 데모 에뮬레이터인지 먼저 확인한다. 운영 환경을 가리키는 앱 서버는 이 검사에 사용하지 않는다.

## Google 계정 전용 로그인

`npm run test:editor`의 `editor-google-auth.mjs`가 로컬 Google 계정 선택, 필수 동의, 경로 복귀, 로그아웃과 재로그인을 검증한다. 예전 재설정 링크, 이메일·비밀번호 입력과 요청 부재, 390px 팝업 취소 후 재시도도 포함한다. `npm run test:http`는 이전 비밀번호 토큰·세션의 거부와 같은 UID의 Google 로그인 복구를 검사한다. 운영용 Google 계정, 메일, 비밀번호가 필요하지 않다.

## 사용자별 도메인 검증

데모 에뮬레이터를 실행하고 별도 터미널에서 아래 명령을 사용한다. 운영 주소 형식으로 빌드하되 서버와 Firebase는 로컬에서만 실행한다. 로컬 Auth에서 Google 계정으로 회원가입하고 필수 약관에 동의한다. 카페 예시를 선택하고 대표 사진을 바꾼 뒤 공개 전 검토를 마친다. 편집기 API와 방문자 요청의 호스트는 실제 주소 형식을 유지하되 HTTP 연결은 루프백으로만 보낸다. 클라우드 포트 설정이라면 모든 터미널에서 `MODU_CLOUD_EMULATORS=1`을 사용한다.

```powershell
$env:LOCAL_APP_PORT = "3758"
$env:NEXT_DIST_DIR = ".next-domain-check"
node scripts/studio-qa/serve.mjs build --domains
node scripts/studio-qa/serve.mjs start --domains
# 서버 실행 후 다른 터미널에서
$env:LOCAL_APP_PORT = "3758"
node scripts/studio-qa/serve.mjs domains
```

사진 업로드, 공개 주소 미리보기와 복사, QR 저장, 이전 링크, 공유 이미지, 조회 통계, 문의함, 다른 사이트와의 분리, 이용 기간 만료를 검사한다. 화면은 `.local/modu-qa/regression/domain-*.jpg`에 저장한다.

## 변경 전 기준과 새 빌드

변경 전 비교와 F 시나리오에는 기준 커밋 `0dae128`의 별도 소스 사본이 필요하다. 새 작업 트리의 `scripts/studio-qa`를 그 사본에도 복사한다. 의존성 디렉터리는 복사하지 않고 각 사본에 위 설치 과정을 적용한다. Next 빌드는 각 사본에서 한 번씩 실행한다. 에뮬레이터는 두 서버가 공유하며 초기 데이터 생성부터 모든 비교가 끝날 때까지 계속 켜 둔다.

```powershell
# 기준 사본의 별도 터미널에서는 3471, 현재 프로젝트에서는 3492
$env:LOCAL_APP_PORT = "3492"
$env:NEXT_DIST_DIR = ".next-modu-candidate"
node scripts/studio-qa/serve.mjs build
node scripts/studio-qa/serve.mjs start
```

`serve.mjs`는 앱의 `scripts/local-env.mjs`를 이용해 데모 설정으로 Next 프로덕션 빌드와 서버를 실행한다. Next는 사용자 지정 출력 폴더를 tsconfig.json과 next-env.d.ts에 기록할 수 있다. 생성 파일 변경은 앱 수정과 분리한다. 두 서버가 준비되면 이후 검사는 모두 **현재 프로젝트**의 다른 터미널에서 실행한다. 의존성이 설치된 기본 경로 외에 Playwright 브라우저를 설치한 경우 설치 때와 동일한 PLAYWRIGHT_BROWSERS_PATH를 사용한다.

```powershell
# 빈 데모 환경에서 한 번만 실행한다. 같은 주소를 이미 등록한 환경에서는 건너뛴다.
$env:PORT = "3471"
node scripts/studio-qa/before.mjs
node scripts/studio-qa/legacy.mjs
node scripts/studio-qa/public.mjs before
node scripts/studio-qa/perf.mjs before 3471 modu-benchmark 3
if (!(Test-Path -LiteralPath docs/modu-studio/initial-performance.json)) {
  Copy-Item -LiteralPath docs/modu-studio/before-performance.json -Destination docs/modu-studio/initial-performance.json
}
```

`modu-benchmark`는 이전 제작기로 발행한 원페이지다. `modu-legacy`는 이전 제작기로 발행한 탭형 강사 사이트다. 후자는 최초 공개 문서를 `.local/modu-qa/legacy-copy.json`에 보관해 새 빌드의 저장 전후 응답과 깊은 비교를 한다. 기준 사본 없이 새 제작기만 검사할 때는 아래에서 legacy, public, cross, sheets와 기존 주소 성능 비교를 생략할 수 있다.

## 홈의 제작 과정 다시 촬영하기

로컬 테스트용 서버와 Firebase Emulator가 준비된 상태에서만 실행한다. 실제 계정, 실서비스 주소와 운영 이미지 보관함을 쓰지 않는다. Chromium, FFmpeg와 FFprobe가 필요하다.

```sh
node scripts/studio-qa/record-making.mjs
node scripts/studio-qa/record-making.mjs --phone
node scripts/studio-qa/assemble-making.mjs
node scripts/studio-qa/editor-empty.mjs
```

`.local/modu-qa/making/`에서 클릭 위치, 사진 교체 결과, 개인정보 포함 여부를 확인한다. 검토한 `cafe-wide.mp4`, `cafe-phone.mp4`, 기기별 네 단계의 WebP 이미지만 `public/how-it-works/`에 복사한다. `making-timings.json`은 `src/components/`에 넣는다. 다시 빌드한 뒤 `node scripts/studio-qa/editor-making.mjs`와 `node scripts/studio-qa/landing.mjs`를 실행한다.

## 단위·서버·브라우저 검사

```powershell
$env:PORT = "3492"
$env:LOCAL_APP_PORT = "3492"
npm run typecheck
npm run lint
npm test
npm run test:http
node --input-type=module -e "import{localEnv}from'./scripts/local-env.mjs';import{spawnSync}from'node:child_process';process.exit(spawnSync(process.execPath,['node_modules/vitest/vitest.mjs','run','tests/integration.test.ts','tests/inquiries-integration.test.ts','tests/rules.test.ts'],{env:localEnv,stdio:'inherit',windowsHide:true}).status??1)"
node scripts/studio-qa/landing.mjs
node scripts/studio-qa/flow.mjs
node scripts/studio-qa/flow.mjs mobile
node scripts/studio-qa/design-flow.mjs
node scripts/studio-qa/stress.mjs
node scripts/studio-qa/rescue.mjs
node scripts/studio-qa/typing.mjs
node scripts/studio-qa/contact.mjs
node scripts/studio-qa/existing.mjs
node scripts/studio-qa/themes.mjs
node scripts/studio-qa/legacy.mjs
node scripts/studio-qa/responsive.mjs
node scripts/studio-qa/accessibility.mjs
node scripts/studio-qa/sweep.mjs
node scripts/studio-qa/public.mjs
$env:ENGINE = "firefox"
node scripts/studio-qa/cross.mjs
$env:ENGINE = "webkit"
node scripts/studio-qa/cross.mjs
Remove-Item Env:ENGINE
node scripts/studio-qa/sheets.mjs
```

명령마다 종료 코드 0을 확인한다. 모든 브라우저 스크립트는 새 가상 계정과 주소를 쓴다. 예외로 legacy는 기존 계정에 재접속하고 public은 같은 공개 사이트를 읽는다. stress와 rescue에서 브라우저 요청에 의도적으로 주입한 503과 충돌 409, 접근 차단 검사에서 나오는 PERMISSION_DENIED는 각 테스트 단언과 함께 확인한다. 기본 동작은 Edge 채널을 사용하는 헤드리스 Chromium이다.

- landing은 방향키로 표지를 선택하고, 전체 보기·닫기, 모바일 메뉴 이동과 스와이프, 선택한 예시가 모의 로그인 뒤에도 일치하는지 검사한다.
- flow와 design-flow에서 사진·문구 수정, 영역 순서와 숨김, 디자인 교체, 미리보기, 발행, 주소·QR, 문의 접수까지 검사한다.
- stress와 rescue에서 0·1·31장, 긴 콘텐츠, 섹션 16개, 재시도, 연결 중단, 초안 복구, 두 창 충돌을 재현한다.
- contact는 연락 수단과 온라인 접수의 조합별 공개 상태, 전화·카카오 링크 및 모바일 하단 고정 버튼과 맨 위로 링크의 겹침을 검사한다.
- existing은 기존 사용자가 다른 예시를 열었을 때 내 사진과 글로 디자인 비교, 취소, 실제 적용, 교체 확인, 파일 내보내기 제거, 교체 실행 취소와 공개본 보존을 확인한다. 파일 크기와 형식 오류, 보관함에 없는 사진, 유효한 초안 파일의 불러오기·취소·복원도 검사한다.
- typing은 Chromium의 IME 입력 모사 기능으로 한글 조합 도중 지연된 저장 응답을 보내고 초점·커서·새로고침 결과를 확인한다.
- themes가 같은 사이트에 여덟 디자인을 차례로 적용해 발행한다. 8개 너비에서 편집 도구의 높이를 뺀 미리보기와 같은 크기로 별도 방문자 창을 맞춘다. 주요 영역의 위치·크기를 2px 오차 이내로 비교하고 글꼴·색상·사진 주소·문구를 대조한다. 실제 방문자 크기로도 화면 넘침을 검사한다.
- responsive, sweep, cross는 편집기, 사진 없는 표지와 다른 브라우저를 각각 검사한다. accessibility는 보관함의 초안 파일 창과 기존 사용자 선택 흐름을 포함해 axe가 판정하는 접근성 위반을 검사한다. public은 초기 스크립트 경로와 편집기·인증 코드, 대표 사진 요청 횟수와 픽셀 크기, 스크립트를 끈 HTML, 기본 아이콘, 캐시 정책, 글꼴, 사진 확대와 키보드 이동을 확인한다.
- sheets는 캡처를 한눈에 볼 수 있도록 모은다. gallery는 로컬 HTML을 열고 비교 단계, 디자인, 확대 보기와 파일 연결을 검사한다.

## 개발 서버 확인

새 작업 트리에서 로컬 데모 에뮬레이터를 유지한다. 개발 서버는 Webpack과 기본 Next.js 초기화를 사용하며, 운영 빌드의 방문자 코드와 구분해 확인한다. 다른 빌드가 같은 작업 트리의 TypeScript 설정을 쓰는 동안에는 시작하지 않는다.

```powershell
$env:LOCAL_APP_PORT = "3512"
$env:NEXT_DIST_DIR = ".next-modu-checkup"
npm run dev:local
```

다른 터미널에서 아래 명령으로 기존 공개 문서, 모바일 메뉴와 사진 확대, 새 계정의 편집기와 저장 전후 표지 사진 및 제목을 확인한다. 처음 실행하면 화면별 컴파일이 끝나기까지 시간이 걸릴 수 있다.

```powershell
$env:PORT = "3512"
node scripts/studio-qa/dev.mjs
node scripts/studio-qa/dev-editor.mjs
```

## 로딩 성능

다른 빌드나 검사와 동시에 실행하지 않는다. 별도 터미널에서 다음 명령으로 기존 원페이지의 HTML과 스타일, 사진만 메모리에 보관한 정적 비교 서버를 실행한다. 상호작용 및 자바스크립트로 불러오는 기존 글꼴은 빠져 있다. 새 원페이지는 같은 시스템 글꼴을 사용하는 정적 비교본을 3491번에서 함께 준비한다. 각 서버 명령은 별도 터미널에서 실행한다.

```powershell
node scripts/studio-qa/static.mjs 3492 3490

# 새 터미널
$modern = (Get-Content -Raw docs/modu-studio/scenario-a.json | ConvertFrom-Json).id
node scripts/studio-qa/static.mjs 3492 3491 $modern
```

검사 터미널에서 다음을 실행한다. 비교 대상인 변경 전 빌드(3471번)의 측정 기록도 같은 환경에서 준비한다. 필요한 경우 CHROME_PATH에 Edge 또는 Chromium 실행 경로를 지정하고 전후에 같은 브라우저를 유지한다.

```powershell
$modern = (Get-Content -Raw docs/modu-studio/scenario-a.json | ConvertFrom-Json).id
$many = (Get-Content -Raw docs/modu-studio/scenario-d.json | ConvertFrom-Json).id
node scripts/studio-qa/perf.mjs before 3471 modu-benchmark 3
node scripts/studio-qa/perf.mjs after 3492 modu-benchmark 3
node scripts/studio-qa/perf.mjs static 3490 modu-benchmark 3
node scripts/studio-qa/perf.mjs modern 3492 $modern 3
node scripts/studio-qa/perf.mjs static-modern 3491 $modern 3
node scripts/studio-qa/perf.mjs many 3492 $many 3
node scripts/studio-qa/throttled.mjs 3492 3491
node scripts/studio-qa/results.mjs --write
node scripts/studio-qa/results.mjs
node scripts/studio-qa/gallery.mjs --final
```

모바일과 데스크톱을 번갈아 측정하고 기기별로 각 지표의 중앙값을 구한다. 첫 실행 전에 해당 주소로 서버 응답을 확인하며 매회 새 브라우저 프로필을 연다. 사진 응답이 없거나 핵심 리소스에 HTTP 오류가 있으면 실패한다. 이전 빌드의 로컬 Vercel Analytics 404는 오류로 기록하되 측정을 계속한다. Event Timing의 인위적 메뉴·갤러리 조작은 실제 방문자의 INP와 구분한다.

`throttled.mjs`는 Lighthouse와 별도로 Edge 모바일 화면의 네트워크와 CPU를 직접 제한한다. 390×844, 기기 배율 2, 다운로드 1.6Mbps, 업로드 750kbps, 지연 150ms, CPU 4배 감속을 적용한다. 새 페이지와 그 정적 비교본, 사진 31장 사이트의 순서를 매회 바꾸고 브라우저 컨텍스트를 새로 열어 각각 3회 검사한다. 표지 파일 크기와 LCP 대상, 내비게이션이 연결되는 시점을 기록한다. 운영 빌드에서는 메뉴 열기와 Escape 닫기도 확인한다.

`results.mjs`는 미리보기와 공개본 64쌍의 위치·크기·스타일 검사 및 대표 사진 수신 기록을 확인한다. 성능 측정 주소와 제작 시나리오의 주소가 일치하는지, 기기별로 각 3회 측정했는지와 리소스 오류를 검사한다. 별도 네트워크·CPU 제한 검사 9회의 주소와 대표 사진도 대조한다. `--write`로 기기와 지표별 중앙값을 `gallery.html`에 넣은 뒤 옵션 없이 실행하면 차트가 측정 결과와 일치하는지 확인할 수 있다. `gallery.mjs --final`은 차트 전환, 8개 너비와 전체 이미지·링크를 검사한다. 결과 HTML은 네트워크 연결 없이 브라우저에서 열 수 있다.

## 결과 위치

- [최종 빌드와 검사 항목](../../docs/modu-studio/verification.json)은 이번 검증 때의 커밋 및 실행 결과를 정리한 기록이다. 다시 테스트할 때 자동으로 갱신되는 파일은 아니다.
- [검증 보고서](../../docs/modu-studio/REPORT.md)와 [화면 비교](../../docs/modu-studio/gallery.html)
- `docs/modu-studio`에 선별한 화면과 수치가 다시 생성된다. 같은 이름의 기존 검증 자료를 덮어쓰므로 비교 원본을 유지할 경우 별도 사본에서 검사한다.
- `.local/modu-qa`는 중간 캡처, 테스트 데이터와 Lighthouse 원본 보고서를 담는 로컬 전용 경로다. 커밋에 포함하지 않는다.

## 내 사진으로 시작하기와 운영 도구

이번 비교의 기준은 `773c614`다. 앞 절과 같은 방식으로 원래 제작기 `0dae128`(3471), 직전 편집기 `773c614`(3540), 현재 버전(3537)을 별도 폴더에서 빌드하고 같은 로컬 에뮬레이터에 연결한다. 세 빌드의 화면과 결과 파일을 보관하려면 테스트를 실행하는 창에서 먼저 `$env:MODU_UX_QA = "1"`을 설정한다. 테스트 출력은 `.local/modu-qa/regression`으로 분리되며 기존 보고서의 캡처를 덮어쓰지 않는다. 이전 버전을 새로 빌드할 때는 현재 폴더의 검증 스크립트를 사용한다.

```powershell
$env:MODU_UX_QA = "1"
$env:PORT = "3471"
# 새 에뮬레이터에서 한 번만 실행한다.
node scripts/studio-qa/before.mjs
node scripts/studio-qa/legacy.mjs

$env:PORT = "3540"
node scripts/studio-qa/prior.mjs

$env:PORT = "3537"
# 기본 비교본은 Edge다. WebKit과 Firefox 결과는 브라우저 이름을 붙여 별도로 저장한다.
$env:ENGINE = "webkit"
node scripts/studio-qa/guided.mjs mobile
$env:ENGINE = "firefox"
node scripts/studio-qa/guided.mjs mobile
Remove-Item Env:ENGINE
node scripts/studio-qa/guided.mjs mobile
node scripts/studio-qa/guided.mjs
node scripts/studio-qa/tour.mjs
node scripts/studio-qa/industries.mjs
node scripts/studio-qa/photo-recovery.mjs
node scripts/studio-qa/visits.mjs
```

- `guided.mjs`는 시작 사진의 전송 시점, 8개 표지, 업종 추천, 전체 미리보기, 로그인 이후 복원, 편집·전체 구성·자동 배치·다듬기와 발행 후 비교를 검사한다. PC에서는 두 번째 사진 업로드를 한 번 실패시키고 이미 등록된 사진을 중복 전송하지 않는지 확인한다.
- `tour.mjs`는 인증 후 내 사진으로 시작, 선택 취소, 사진 보관 시간 만료 후 재선택과 네 대화상자의 8개 너비를 검사한다. `photo-recovery.mjs`는 기기 저장이 실패할 때 글만 이어가는 선택을 검사한다.
- `industries.mjs`는 사진을 13장 골랐을 때 12장 제한과 다시 선택하는 동작을 확인한다. 같은 글과 사진으로 11가지 업종을 입력한 뒤 추천 표지, 전체 미리보기, 갤러리 배치와 사진 전송 시점을 검사한다. 개인 도예가의 이름과 직업이 공방 소개로 바뀌지 않는지도 확인한다.
- `visits.mjs`는 남은 예시 안내, 공개된 정보만 포함하는 홍보 이미지와 QR, 사진 해석 실패 후 글로 만든 이미지, 앱 공유 인자, 집계 켜기·끄기, 방문·조회·클릭·문의, 추적 거부를 확인한다. 두 PNG의 QR 표시를 확인할 때는 공개 주소의 예상 기호와 다운로드한 이미지의 각 칸을 대조한다. 기기 공유 동작은 모의 함수로 검사하며 실제 메시지를 보내지 않는다. `legacy.mjs`는 이 모드에서 기존 탭 화면의 통계를 켜고 다른 탭이 나중에 나타날 때 집계되는지 확인한 뒤 다시 끄고 원래 초안과 공개본을 대조한다.
- 같은 설정으로 앞의 제작·공개 회귀 검사 전체를 실행한다. `sheets.mjs`는 모든 캡처가 있어야 하므로 마지막에 실행한다. Lighthouse를 실행할 때는 다른 빌드와 테스트를 멈추고 동일한 공개 주소를 비교한다.

```powershell
$base = ".local/modu-qa/regression"
$modern = (Get-Content -Raw "$base/scenario-a.json" | ConvertFrom-Json).id
$many = (Get-Content -Raw "$base/scenario-d.json" | ConvertFrom-Json).id
# 별도 터미널에서 $modern도 같은 값으로 설정한다.
node scripts/studio-qa/static.mjs 3537 3541 $modern
```

```powershell
$env:MODU_UX_QA = "1"
node scripts/studio-qa/guided-comparison.mjs 3537 3540 3541
node scripts/studio-qa/perf.mjs ux-prior 3540 $modern 3
node scripts/studio-qa/perf.mjs ux-guided 3537 $modern 3
node scripts/studio-qa/perf.mjs ux-plain 3541 $modern 3
node scripts/studio-qa/perf.mjs ux-many 3537 $many 3
node scripts/studio-qa/perf.mjs ux-old 3540 modu-benchmark 3
node scripts/studio-qa/perf.mjs ux-compat 3537 modu-benchmark 3
node scripts/studio-qa/throttled.mjs 3537 3541
# 기존 사이트 모바일 첫 실행이 목표를 초과해 별도로 실시한 검사
node scripts/studio-qa/perf.mjs ux-recheck 3537 modu-benchmark 3
node scripts/studio-qa/throttled.mjs 3537 3540 legacy
```

`guided-comparison.mjs`는 서버가 보낸 본문에서 하단 모두페이지 링크의 로컬 포트만 통일해 비교하며, 정적 대조군과 현재 페이지의 본문은 원문 그대로도 대조한다. 대표 사진 파일의 바이트와 방문 통계 비활성화도 확인한다. 추가 측정은 원래 36회와 합치지 않는다. 두 빌드의 기존 사이트는 같은 회선 조건에서 5초 이상 관찰해 첫 표시와 글꼴 로드 시점도 남긴다.

최종 증빙은 `docs/modu-ux/screens`에 검토한 캡처, `docs/modu-ux/qa`에 가상 계정의 검사 결과와 성능 요약을 보관한다. 원시 Lighthouse 파일, 로그인 상태, 로컬 인증 정보는 저장소에 넣지 않는다. 검토한 Lighthouse 요약을 `docs/modu-ux/qa`에 옮긴 뒤 `node scripts/studio-qa/guided-metrics.mjs`를 실행하면 36회 측정값이 오프라인 화면에 들어간다. `node scripts/studio-qa/guided-gallery.mjs`는 인터넷 요청을 차단하고 커밋된 화면 비교 파일을 8개 너비로 열어 단계별 선택, 전체 크기·화면 맞춤·닫기와 초점 복귀, 20개 이미지의 로딩을 확인한다. 기기 두 가지와 지표 일곱 가지를 전환해 차트에 표시한 중앙값을 원본 요약과 대조한다.

## 예시 사이트, 이전 버전, 공개 전 점검

이 단계는 1차 개편 `5a6bd0b`와 직전 `55a6250`을 비교한다. 앞에서 설명한 것처럼 프로젝트마다 별도의 폴더를 사용한다. 초기 `0dae128` 제작기는 3471, 직전 버전은 3483, 1차 개편의 프로덕션 빌드는 3482 포트다. 전부 하나의 로컬 demo-woori에 연결한다. 3471에서 `MODU_UX_QA=1`을 설정하고 `before.mjs`, `legacy.mjs`로 가상 사이트 두 개를 한 번 만든다. 아래 명령은 모두 현재 저장소 루트에서 실행한다. 이전 단계의 계정이나 운영 서비스는 필요하지 않다.

```powershell
$env:MODU_UX_QA="1"
$env:PORT="3482"
$env:LOCAL_APP_PORT="3482"
$env:ENGINE="msedge"
node scripts/studio-qa/showcase.mjs
node scripts/studio-qa/showcase-a11y.mjs
node scripts/studio-qa/showcase-pairs.mjs 3483
node scripts/studio-qa/version-flow.mjs
node scripts/studio-qa/version-flow.mjs mobile
node scripts/studio-qa/comparison-flow.mjs
node scripts/studio-qa/comparison-flow.mjs mobile
node scripts/studio-qa/landing.mjs
node scripts/studio-qa/guided.mjs
node scripts/studio-qa/guided.mjs mobile
node scripts/studio-qa/visits.mjs
node scripts/studio-qa/flow.mjs
node scripts/studio-qa/flow.mjs mobile
node scripts/studio-qa/design-flow.mjs
node scripts/studio-qa/legacy.mjs
node scripts/studio-qa/public.mjs
node scripts/studio-qa/accessibility.mjs
foreach ($engine in @("firefox","webkit")) {
  $env:ENGINE=$engine
  node scripts/studio-qa/showcase.mjs compact
  node scripts/studio-qa/cross.mjs
  node scripts/studio-qa/guided.mjs mobile
}
$env:ENGINE="msedge"
```

- `showcase.mjs`는 모바일 상호작용, 3가지 필터, 보관과 초기화, 기기 전환, 사진 업로드 시점, 8가지 문의 동작, 예시 주소 14개와 화면 폭 재조정을 검사한다. `compact`는 390·1440px를 사용한다. 기기별로 별도 탭을 사용하고 실제 크기 변경도 검사한다.
- `showcase-pairs.mjs`는 이전 홈과 갤러리, 셰프·꽃집·인테리어의 변경 전후를 같은 크기로 캡처한다. `showcase-a11y.mjs`는 홈·목록·모달·개별 예시에서 axe 검사를 실행한다.
- `version-flow.mjs`는 문구 추천과 대표색, 움직임 선택, 예시 종류 필터와 공개 점검, 저장·복원·새로고침과 공개본 분리를 검사한다. `comparison-flow.mjs`는 사진 연결과 순서, 삭제 후 복구, 공개본의 키보드 비교와 문의 연결을 확인한다.
- 상세 회귀 검사는 앞 절의 `stress`, `rescue`, `typing`, `contact`, `existing`, `themes`, `responsive`, `sweep`, `tour`, `industries`, `photo-recovery`도 실행한다. 결과는 `.local/modu-qa/regression`, 신규 예시 검사는 `.local/modu-qa/showcase`에 쓴다.

성능 검사에서는 `flow.mjs`와 `stress.mjs`에서 각각 만든 가상 주소가 필요하다. 아래 첫 블록은 별도 터미널에서 실행해 결과를 메모리에 보관한다. 검사가 끝날 때까지 개발 서버의 변경 감지, 다른 빌드와 브라우저 검사를 멈춘다.

```powershell
$modern = (Get-Content -Raw .local/modu-qa/regression/scenario-a.json | ConvertFrom-Json).id
node scripts/studio-qa/static.mjs 3482 3484 $modern
```

```powershell
$env:MODU_UX_QA="1"
$env:ENGINE="msedge"
$env:PORT="3482"
$modern = (Get-Content -Raw .local/modu-qa/regression/scenario-a.json | ConvertFrom-Json).id
$many = (Get-Content -Raw .local/modu-qa/regression/scenario-d.json | ConvertFrom-Json).id
node scripts/studio-qa/guided-comparison.mjs 3482 3483 3484 showcase
node scripts/studio-qa/perf.mjs showcase-prior 3483 modu-benchmark 3
node scripts/studio-qa/perf.mjs showcase-current 3482 modu-benchmark 3
node scripts/studio-qa/perf.mjs showcase-modern 3482 $modern 3
node scripts/studio-qa/perf.mjs showcase-recheck 3482 $modern 3
node scripts/studio-qa/perf.mjs showcase-plain 3484 $modern 3
node scripts/studio-qa/perf.mjs showcase-many 3482 $many 3
node scripts/studio-qa/throttled.mjs 3482 3484
node scripts/studio-qa/throttled.mjs 3482 3483 legacy
```

새 업종별 동작이 없던 이전 버전은 그때 만들 수 있던 기존 사이트 두 개로 비교한다. 신규 사이트는 같은 본문·사진의 스크립트 없는 복사본과 비교한다. 회선과 CPU를 직접 제한한 별도 측정은 Lighthouse 결과에 합치지 않는다.

첫 입력은 `flow.mjs`에서 만든 신규 주소로 검사한다. 회선 속도와 무관하게 DOM을 파싱한 직후에 입력한 경우를 재현하려고 첫 프레임을 모사한다. 이 결과를 성능 수치나 물리적인 기기 사용 결과로 집계하지 않는다.

```powershell
foreach ($engine in @("msedge","firefox","webkit")) {
  $env:ENGINE=$engine
  node scripts/studio-qa/first-interaction.mjs
}
$env:ENGINE="msedge"
```

동일한 에뮬레이터의 다른 프로덕션 빌드(3485)를 비교할 때는 `node scripts/studio-qa/throttled.mjs 3485 3482 pair`로 같은 신규 사이트를 각 6번씩 번갈아 연다. `showcase-release-pair.json`은 이 쌍의 관찰 자료다. 다른 실험에 앞서 기록을 별도 이름으로 보관한다. `showcase-opt`와 `showcase-release`의 기록은 최종판에 넣지 않은 중간 시험들이다.

### 모바일 홈에서 고른 항목 열기

모바일 홈 개선판의 로컬 서버 포트를 `PORT`로 지정한다. 예를 들어 다음처럼 실행한다.

```powershell
$env:MODU_UX_QA="1"
$env:PORT="3483"
foreach ($engine in @("msedge","firefox","webkit")) {
  $env:ENGINE=$engine
  node scripts/studio-qa/mobile-showcase.mjs
  if ($LASTEXITCODE -ne 0) { throw "모바일 예시 검사 실패 $engine" }
}
$env:ENGINE="msedge"
```

터치를 켜고 320·360·361·375·390·430·600·760px에서 8개 업종의 25개 선택 상태를 비교한다. 320px와 390px에서는 고른 항목으로 이동한 뒤 닫기와 초점 복귀, 문의 내용 반영을 확인한다. 문의는 전송하지 않는다. `quick`을 끝에 붙이면 390px만 검사한다. 결과는 `.local/modu-qa/showcase/mobile-items-<엔진>.json`에 기록하므로 전체 검사 파일을 보존하려면 빠른 검사를 먼저 실행한다.

### 사진 전송과 예시 이름 확인

1차 개편 `5a6bd0b`를 3482, 최종 코드를 3485, 앞서 사용한 직전 코드 `55a6250`을 3483에서 각각 빌드한다. 따로 둔 작업 폴더에서 `LOCAL_APP_PORT`와 `NEXT_DIST_DIR` 값을 지정한다. 기존 3482 가상 주소를 재사용한다. 아래 검사는 최종 저장소 루트에서 실행한다.

```powershell
$env:PORT="3485"
$env:MODU_UX_QA="1"
$env:LOCAL_APP_PORT="3485"
$modern = (Get-Content -Raw .local/modu-qa/regression/scenario-a.json | ConvertFrom-Json).id
$many = (Get-Content -Raw .local/modu-qa/regression/scenario-d.json | ConvertFrom-Json).id
node scripts/studio-qa/thumbnail-encoding.mjs
foreach ($engine in @("msedge","firefox","webkit")) {
  $env:ENGINE=$engine
  node scripts/studio-qa/photo-delivery.mjs 3482
  node scripts/studio-qa/first-interaction.mjs
  node scripts/studio-qa/name-check.mjs mobile
  $env:PORT="3482"
  node scripts/studio-qa/type-weights.mjs before
  $env:PORT="3485"
  node scripts/studio-qa/type-weights.mjs
}
$env:ENGINE="webkit"
node scripts/studio-qa/showcase.mjs
node scripts/studio-qa/cross.mjs
node scripts/studio-qa/version-flow.mjs mobile
node scripts/studio-qa/comparison-flow.mjs mobile
node scripts/studio-qa/guided.mjs mobile
$env:ENGINE="msedge"
node scripts/studio-qa/name-check.mjs
```

`thumbnail-encoding.mjs`는 예시 사진 중 긴 변이 640px 이하인 파일의 픽셀 크기와 인코딩 용량을 비교한다. `photo-delivery.mjs`는 브라우저에서 갤러리 사진을 전부 열고 실제로 선택된 썸네일만 비교한다. `name-check.mjs`는 표지의 이름을 바꾼 뒤 안내에 따라 남은 예시 이름을 모두 고치고 발행한 결과를 검사한다.

`type-weights.mjs`는 브라우저가 표시한 27px 한글 문구를 무손실 화면으로 받아 같은 바탕에서 보통 굵기와 굵은 글씨의 실제 픽셀을 비교한다. 이 표본에서 글자의 진하기 차이가 10% 이하면 검토 대상으로 삼는다. 1차 개편을 확인할 때는 `before` 인자로 원자료만 남긴다. 글꼴 구현 문제가 있어도 CSS의 계산값은 서로 다를 수 있다. 스크린샷에서의 픽셀 차이는 공인된 가독성 지표가 아니며 사람이 읽는 속도를 뜻하지 않는다.

정적 서버는 별도 창에서 `node scripts/studio-qa/static.mjs 3485 3486 $modern`으로 실행한다. 변수는 앞 명령과 같이 설정한다. 이전 결과를 보존할 때는 `showcase-comparison-inputs.json`과 `showcase-release-pair.json`을 별도 폴더에 복사한 후 아래를 실행한다. 최종판의 두 결과물은 각각 `showcase-final-inputs.json`, `showcase-final-pair.json`으로 구분했다.

```powershell
node scripts/studio-qa/guided-comparison.mjs 3485 3483 3486 showcase
node scripts/studio-qa/perf.mjs showcase-final-cover 3485 $modern 3
node scripts/studio-qa/perf.mjs showcase-final-many 3485 $many 3
node scripts/studio-qa/perf.mjs showcase-final-legacy 3485 modu-benchmark 3
node scripts/studio-qa/perf.mjs showcase-final-static 3486 $modern 3
node scripts/studio-qa/perf.mjs showcase-final-second 3485 $modern 3
node scripts/studio-qa/throttled.mjs 3485 3482 pair
```

커밋된 자료는 `node scripts/studio-qa/report-showcase.mjs`로 오프라인 검증한다. 예시 8종과 같은 내용에 적용한 디자인 8종 등 82개 화면의 디코딩과 크기, 키보드와 초점, 7가지 성능 지표를 모든 너비에서 확인한다. 새 결과로 교체할 때는 가상 사이트로 생성된 `showcase-*-performance.json` 중 비교 화면에서 사용하는 각 조건의 파일을 검토해 `docs/modu-showcase/qa`에 둔 뒤 `node scripts/studio-qa/report-showcase.mjs copy measure`를 실행한다. `copy`는 선택한 JPG를 옮기고 `measure`는 측정값을 갱신한다. `portable` 인자로 실행하면 `.local/modu-qa/모두페이지-전후-비교.html`에 그림과 데이터를 포함한 단일 파일을 만들고 다시 검사한다. 원시 Lighthouse 결과와 인증 정보, 가상 계정의 전체 사이트 문서는 커밋하지 않는다.
