# Talmood BandScheduler

탈무드 밴드 프로젝트와 합주 일정을 관리하는 웹 앱입니다.

- 서비스: https://binhaim.github.io/Talmood-BandScheduler/
- 데이터: Firebase Realtime Database
- 배포: GitHub Pages

## 멤버 캘린더 구독

메인 화면에서 멤버를 선택하면 휴지통에 없는 모든 프로젝트의 해당 멤버 합주 일정을 고정 `.ics` URL로 구독할 수 있습니다(개인 연습은 포함하지 않음). [Pages 배포 워크플로](.github/workflows/deploy-pages.yml)가 Firebase 데이터를 읽어 구독 파일을 다시 만들고, **바뀐 피드가 있을 때만** 배포합니다. 캘린더 앱의 실제 반영 시점은 서비스별 구독 갱신 주기에 따릅니다. Google 캘린더는 몇 시간에서 하루가 걸리고, 이 주기는 조절할 수 없습니다.

### 캘린더 피드 자동 갱신 (외부 스케줄러)

GitHub의 예약 실행(`schedule`)은 몇 시간씩 밀리고, 60일간 커밋이 없으면 자동으로 꺼집니다. 그래서 갱신은 외부 스케줄러가 약 10분마다 `workflow_dispatch`를 호출하는 방식을 주 경로로 씁니다. `deploy-pages.yml`에는 `schedule`이 없어서 꺼지지 않습니다. [calendar-refresh.yml](.github/workflows/calendar-refresh.yml)은 외부 스케줄러가 멈췄을 때를 위한 보조 경로입니다.

1. **토큰 만들기** — GitHub → Settings → Developer settings → Fine-grained tokens
   - Repository access: 이 저장소만
   - Permissions: **Actions: Read and write** (다른 권한은 필요 없음)
   - 만료일을 정했다면 만료 전에 새 토큰으로 바꿔야 합니다.
2. **스케줄러 등록** — 예: [cron-job.org](https://cron-job.org)에서 10분 간격 작업을 하나 만듭니다.
   - URL: `https://api.github.com/repos/binhaim/Talmood-BandScheduler/actions/workflows/deploy-pages.yml/dispatches`
   - Method: `POST`
   - Headers: `Authorization: Bearer <토큰>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`
   - Body: `{"ref":"main"}`
   - 성공하면 `204` 응답을 받습니다.
3. **확인** — Actions 탭에서 10분마다 `workflow_dispatch` 실행이 생기는지 봅니다. 바뀐 일정이 없으면 `deploy` 작업은 건너뜁니다.

피드가 바뀌지 않았어도 강제로 배포하려면 Actions 탭에서 `force`를 켜고 수동 실행합니다.

```sh
npm ci
npm test
npm run generate:feeds -- --output _site/calendars
```

## 일정 확인과 입력

- 홈은 **전체 일정 → 동방 화이트보드 → 프로젝트 목록** 순서입니다. 첫 방문은 모바일에서 **목록**, PC에서 **주간**으로 열리고, 이후 선택한 보기를 기억합니다.
- 프로젝트는 목록에서 선택하거나 **초대 링크**로 엽니다. 코드 입력·복사 기능은 제거했습니다. 기존 프로젝트 링크는 계속 사용할 수 있습니다.
- **확정·배정** 탭은 확정 일정과 일정 배정 화면으로 나뉩니다. 미응답 참여자 수를 확인한 뒤 배정할 수 있습니다.
- **내 시간**에서 다른 사람 현황을 누르면 읽기 전용으로 확인합니다. 날짜·시작·종료 범위 입력, 시간대 이동, 마지막 작업 되돌리기를 지원합니다.
- 동방 시간표는 **오전 9시부터 다음날 오전 9시까지**입니다. `28:30`은 다음날 `04:30`이며, 일정 편집창에 실제 날짜와 시각을 함께 표시합니다. 합주를 30분 단위로 잡으려면 프로젝트의 칸 단위를 30분으로 설정합니다.
- 개인 연습도 일정 카드를 눌러 수정·삭제할 수 있습니다. 여러 사람이 함께 적힌 경우 수정할 사람을 선택합니다. 저장 실패 시 작성 내용이 유지됩니다.
- PC에서는 일정 편집창이 오른쪽에 열립니다. 키보드의 방향키·Space로 시간칸을 조작할 수 있고, 편집창 안에서 Tab으로 이동합니다.
- 개인 연습만 있는 날도 이름·종류로 필터링하고 PNG로 저장할 수 있습니다. 새벽 일정까지 전체 시간표를 내보냅니다.
- 이름이 같아도 참여자는 자동 병합하지 않습니다. 그룹에 이미 등록된 사람을 연결하려면 **기존 참여자 추가**를 사용합니다.
- 시간 단위 변경은 기존 일정과 불가능 시간을 보존할 수 있을 때만 적용합니다. 30분 일정 일부를 정확히 표현할 수 없는 1시간 단위 변경은 차단됩니다.

## 동방 화이트보드

- `작성`에서 인사말(500자), 선택 이름(24자), 사진 한 장을 남길 수 있습니다. 글만 쓰거나 사진만 올려도 됩니다. 네 가지 포스트잇 색을 선택하고, 사진만 모아 보거나 눌러 확대할 수 있습니다.
- 사진은 JPG·PNG·WebP·GIF, 원본 10MB까지 받습니다. 기기에서 최대 1440px·250KB JPEG로 줄이고 메타데이터를 제거한 후 저장합니다. GIF는 첫 장면만 저장됩니다.
- 글과 사진은 `whiteboard/posts/{id}`, `whiteboard/images/{id}`에 한 번의 Realtime Database 쓰기로 저장·삭제합니다. 목록은 최근 24개의 메타데이터부터 읽고, 사진은 화면에 가까워질 때만 가져옵니다. 처음에는 카드 6장을 보여주고 더 보기로 펼칩니다.
- 로그인 없는 공동 게시판입니다. 누구나 게시물을 삭제할 수 있으며 삭제 전에 확인합니다. 실시간 갱신과 저장 실패에도 작성 중인 글·사진을 유지하고, 같은 글의 중복 저장을 방지합니다.
- 글 카드와 사진 확대창의 `댓글`에서 댓글을 읽고 작성할 수 있습니다. 댓글은 500자, 이름은 선택이며 비워 두면 익명입니다. 날짜는 `2026.09.11` 형식입니다. 최근 30개부터 불러오고 `이전 댓글`로 더 볼 수 있습니다.
- 댓글은 `whiteboard/comments/{postId}/{commentId}`에 저장합니다. 닫았다 다시 열거나 실시간 갱신·저장 실패가 있어도 현재 페이지에서 초안을 유지합니다. 누구나 댓글을 삭제할 수 있고, 원글 삭제 시 사진·댓글도 함께 삭제됩니다. 댓글 규칙은 원글이 없는 상태에서 등록하는 것을 차단합니다.
- 배포에는 `index.html`과 `whiteboard-core.js`, `whiteboard-ui.js`, `whiteboard.css`가 필요합니다. Pages 워크플로에서 함께 복사합니다. 데이터베이스 규칙은 별도 배포 대상입니다. `database.rules.json`은 기존 일정 규칙을 유지하고 화이트보드 글과 개별 사진의 읽기·쓰기를 추가합니다. 서버 적용 시 `firebase deploy --only database --project talmood-timetable`을 사용합니다.

## 로컬 검증

```sh
npm ci
npm run check
npm test
npx playwright install chromium
npm run test:browser
```

브라우저 검증은 320px·390px 모바일과 1440px PC에서 주요 화면, 입력·저장 실패·재시도·수정·되돌리기·키보드 조작·PNG 생성, 화이트보드 글·사진·댓글 작성·필터·확대·삭제를 확인합니다. 가상 데이터와 Firebase 대역을 사용하고 모든 네트워크 요청을 가로채므로 운영 일정에는 접근하지 않습니다. 캡처와 결과는 `test-results/browser/`에 생성됩니다.

macOS에 Google Chrome이 있으면 해당 브라우저를 사용합니다. 다른 실행 파일을 지정하려면 `BROWSER_EXECUTABLE_PATH` 환경변수를 설정하세요. Playwright와 로컬 html2canvas 패키지는 검증용 개발 의존성입니다. 서비스 페이지는 기존과 같이 html2canvas를 내보내기 시점에만 불러옵니다.

Firebase CLI와 Java 21이 설치된 환경에서는 `npm run test:firebase`로 실제 Firebase SDK와 로컬 Realtime Database 에뮬레이터를 함께 검증합니다. 기간 연장 후 합주 추가·수정·삭제, 시간 입력·배정·되돌리기, 참여자 재사용·병합, 시간 단위 변경을 확인합니다. 캐시가 비어 있는 첫 저장과 실제 프로젝트 삭제를 구분하며, 테스트는 `demo-talmood-tests`와 로컬 에뮬레이터만 사용합니다.
