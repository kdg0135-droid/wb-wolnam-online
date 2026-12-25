# WB 월남바둑 — 19×19 알떼기 보드게임 (PC·모바일 리뉴얼 · 온라인 1:1)

기획서 기반 WB(월남바둑) 웹게임을 **PC(데스크톱) + 모바일 반응형**으로 리뉴얼한 소스입니다.

## 🌐 라이브 주소 (영구 무료 · GitHub Pages)

**https://kdg0135-droid.github.io/wb-wolnam-online/**

- `gh-pages` 브랜치에 빌드 결과물(`dist/`)이 올라가 있고, GitHub Pages가 이 브랜치 루트를 배포합니다.
- 항상 HTTPS · 만료 없음 · 비용 0원.
- 소스(`main` 브랜치)를 고친 뒤에는 `base: '/wb-wolnam-online/'` 설정으로 `npm run build` → `dist/` 내용을 `gh-pages` 브랜치에 올리면 반영됩니다.
- 온라인 1:1 방의 실시간 연결은 Supabase Realtime Broadcast(공개 publishable 키, DB 테이블 0개)를 사용합니다.

## 로컬 실행

```bash
npm install
npm run build      # 타입 검사(tsc --noEmit) + 프로덕션 빌드 → dist/
npm run preview    # 빌드 결과를 로컬(http://localhost:4173)에서 미리보기
# 또는 개발 서버
npm run dev        # http://localhost:3000
```

빌드된 `dist/` 폴더는 정적 파일이므로 `dist/index.html`을 열거나 간단한 정적 서버로 실행하면 됩니다.
(브라우저 `file://`로 직접 열면 ES 모듈 보안 정책에 막히므로 로컬 서버 사용을 권장합니다.)

## 🌐 온라인 1:1 초대방 (v2.1 신규)

헤더의 **[온라인 1:1]** 버튼(또는 설정 모달 안의 초대방 버튼)에서 방을 만들고 **초대 링크**를 보내면
회원가입·로그인 없이 닉네임만으로 실시간 대전을 할 수 있습니다.

- **방 만들기** → 6자리 방 코드 + 초대 링크(`${origin}${pathname}?room=XXXXXX`) 생성
- 초대 링크로 들어온 **2번째 사람은 자동으로 도전자(player_2)**, **3번째부터는 자동으로 관전자(spectator)**
- 링크로 들어오면 **자동 입장** (`?room=CODE`), 새로고침해도 `sessionStorage`의 `clientId`로 자동 재접속
- 호스트(방장) 권위 동기화: 보드·타이머(`turnEndsAt` epoch ms)·점수 제시·고/스톱·알떼기·레드카드·다음 판이 실시간 미러링
- 내 차례가 아니면 입력이 잠기고 **`⏳ 상대 차례 대기 중…`** 안내가 표시됩니다
- 연결 표시줄: `🟢 방 ABC123 · 방장 vs 도전자 · 관전 N명` + [링크 복사] + [방 정보] + [나가기]

### 연결 방식 (Real-time Transport)

| 모드 | 설명 |
| --- | --- |
| **Supabase Realtime Broadcast** (기본, `.env`에 공개 키가 있을 때) | 기존 Supabase 프로젝트의 공개(publishable/anon) 키로 `wolnam-room-<코드>` 채널에만 접속합니다. **DB 테이블 0개 · 스키마 변경 0건 · 기존 테이블 무접촉** (Broadcast 메시지만 오감). 다른 기기(폰↔PC) 간 실시간 동기화가 됩니다. |
| **BroadcastChannel 로컬 대체** (`.env` 키가 없거나 URL에 `?transport=local`) | 같은 브라우저의 탭끼리만 동기화됩니다. UI에 “로컬 대체 모드” 배지가 표시됩니다. |

`.env.production.local`(또는 `.env.local`)에 아래 두 공개 키만 넣으면 됩니다. (`sb_secret_`/service_role 키는 코드에서 거부됩니다)

```
VITE_SUPABASE_URL="https://<project-ref>.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
```

> ⚠️ 이 키는 브라우저에 공개되도록 만든 클라이언트 키입니다. 이 앱은 Realtime Broadcast 채널만 열고 **데이터베이스는 전혀 읽거나 쓰지 않습니다.**

### 확장 설계 (4인 · 관전자 · e스포츠)

- `src/multiplayer/roomTypes.ts` — `RoomConfig`(`roomId`, `maxPlayers: 2|4|8`, `allowSpectators`, `hostId`, `mode: '1v1'|'multi'|'tournament'`), `RoomRole`(`player_1 | player_2 | spectator`), `GameSnapshot`, `GameIntent`(타입화된 게스트 의도: `SUBMIT_BID`, `GO`, `STOP`, `SELECT_STONE`, `SWITCH_COLOR`, `CENTER_REMOVE`, `NEXT_ROUND`, `REMATCH`, `CANCEL_BID`)
- `src/multiplayer/realtimeTransport.ts` — 플러그형 `RealtimeTransport` (Supabase Realtime ↔ BroadcastChannel)
- `src/multiplayer/roomClient.ts` — 좌석 배정·호스트 하트비트(1초)·게스트 JOIN 하트비트·오프라인 감지·방 종료
- `src/multiplayer/useOnlineRoom.ts` — React 훅 (`?room=` 자동 입장, `sessionStorage` 재접속, 스냅샷 송수신)
- `src/components/OnlineRoomModal.tsx` — 방 만들기/코드 입장/초대 링크/참가자 목록/관전자 안내/나가기 UI

향후 4인·8인은 `maxPlayers`와 좌석 배정만 넓히면 되고, 토너먼트·e스포츠(서버 심판 분리, 옵저버 화면, 기보 저장)는 같은 `GameSnapshot`/`GameIntent` 계약 위에 올릴 수 있습니다.

## 주요 기능

- 19×19 교차판 기본판 + 도면 프리셋 6종 + 랜덤 1~10단계 챌린지
- AI 대전(초급/중급/마스터) · 2인 로컬 대전
- 흑돌 1점 / 백돌 2점, 직선 연결 경로 알떼기, 점수 제시 경쟁, 고(GO)/스톱(STOP), 레드카드, 룰 위반 안내
- 함수정 1~10단계, 함정 배치(드래그 + 모바일 탭 교환), 화점 혼합 패턴
- 음성 인식(브라우저 지원 시, [음성] 버튼을 눌러야 마이크 권한 요청), 절차적 Web Audio 효과음
- localStorage 저장/불러오기, 정답(최적 경로) 보기, 일시정지, 전체화면
- 키보드 단축키: `F` 전체화면, `+`/`-` 판 크기, `0~9` 점수 입력, `C` 정정

## 변경 이력

### v2.1 — 온라인 1:1 초대방 (실시간 멀티플레이)

- 헤더 `[온라인 1:1]` 버튼 + 설정 모달 진입점, 실시간 방 상태 표시줄(`🟢 방 코드 · 방장 vs 도전자 · 관전 N명` + 링크 복사/방 정보/나가기)
- 방 만들기 → 6자리 코드 + 초대 링크, `?room=CODE` 자동 입장, 3번째부터 자동 관전자, `sessionStorage` 재접속
- 호스트 권위 스냅샷 동기화(타이머 `turnEndsAt` epoch ms 보간 포함), 게스트 타입화 Intent, 턴 잠금(`⏳ 상대 차례 대기 중…`)
- Supabase Realtime Broadcast(DB 테이블 0개) + BroadcastChannel 로컬 대체 전송 계층
- 기존 AI 대전·로컬 2인·프리셋·랜덤 1~10단계·규칙/테스트 모달·음성/효과음·모바일 375px/데스크톱 1280px UI 그대로 유지

### v2.0 UI/UX 리뉴얼

- 상태 메시지 라이브 바 추가(정보/성공/경고/오류/음성 색상 구분)
- 헤더 간소화(타이틀 · 게임 시작/새 판 · 규칙 · 정답 · 설정 · 빠른 설정) + 접이식 빠른 설정 바
- 규칙 모달 연결, 설정 모달 안에 엔진 검증 테스트(15종) 연결
- 단위 표기 통일(`점`), 준비 단계 배지(`함정 배치 / 준비 단계`), 한국어 `<title>`/`lang="ko"`
- 판 성공 오버레이(목표 점수 · 시간 보너스 · 총 획득 · 다음 판 버튼 · 3초 자동 진행 카운트다운)
- 시작점 없는 목표 색 경고 + 원클릭 목표 돌 전환, 정답 보기 대체 경로 표시
- 보드 위 과도한 초록 링 제거, 호버/선택/알떼기 경로(①②③, 마지막 수 강조) 정리, 좌표 표시(공간 허용 시)
- 활성 플레이어 시계만 표시(점수 제시/고·스톱/알떼기 단계별 색상 강조, 5초 이하 빨간 점멸)
- PC(1024px+) 2패드 + 중앙 보드 레이아웃, 모바일은 보드 아래 탭형 활성 패드(44px+ 터치 버튼)
- 키보드 `0~9` 점수 입력, `C` 정정 단축키 연결
- 마이크 권한은 페이지 로드 시 자동 요청하지 않고 [음성] 버튼 클릭 시에만 요청
