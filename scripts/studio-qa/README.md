# 제작 도구와 공개 화면 검증

이 폴더의 Playwright, axe와 Lighthouse는 앱과 분리된 검증 도구다. Next.js 서버와 브라우저 검사는 127.0.0.1에서 실행한다. Google 로그인은 Auth 에뮬레이터 팝업에서만 가상 계정을 선택한다. 실제 Firebase 프로젝트, 기존 고객 계정, 배포용 환경 파일이 필요하지 않다.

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
- existing은 기존 사용자가 다른 예시를 열었을 때 내 사진과 글로 디자인 비교, 취소, 실제 적용, 교체 확인, 파일 내려받기, 교체 실행 취소와 공개본 보존을 확인한다. 파일 크기와 형식 오류, 보관함에 없는 사진, 유효한 초안 파일의 불러오기·취소·복원도 검사한다.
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
