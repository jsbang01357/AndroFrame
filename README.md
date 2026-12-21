# 🧬 AndroFrame

**AndroFrame**은 트랜스남성 HRT(테스토스테론 치료) 스케줄을 시뮬레이션하고, 안전성/수술 계획/리포트/데이터 관리를 한 화면에서 수행하는 웹앱입니다.

- ⚠️ 이 프로젝트는 **개발 진행 중 버전**이며, 기능/문구/로직이 계속 변경됩니다.
- Language: `KO / EN` (i18n 기반)

### v2 (현재 작업 중)

Cloudflare Workers 웹앱. 브랜치 `feat/react-migration`.

- Frontend: `React 18` + `Vite` + `TypeScript` (zustand, recharts, react-router)
- Worker: TypeScript. 약동학, 안전성 룰 엔진, 검증을 모두 Worker에서 처리
- 배포: 단일 Worker가 `/api`를 처리하고 정적 자산으로 SPA를 서빙

`backend/`의 FastAPI 구현은 전환 과정에서 먼저 작성한 것으로, 지금은 배포에 쓰이지 않고
**TypeScript 포팅의 수치 대조군**으로만 남아 있습니다. Worker의 parity 테스트가 두 구현을
1e-9 상대오차로 비교합니다.

전환 과정과 이관 중 고친 버그는 [docs/v2_migration.md](docs/v2_migration.md)에 정리했습니다.

### v1 (legacy)

기존 Streamlit 앱은 `legacy/streamlit/`에 그대로 남아 있습니다.
Stack: `Python`, `Streamlit`, `NumPy`, `Pandas`, `Plotly`, `ReportLab`

---

## 핵심 기능

### 1) 시뮬레이션
- 다중 투여 경로 지원: Injection, Oral, Transdermal
- 반복 투여 누적 농도 시뮬레이션
- 시나리오 A/B 비교 모드
- 단위 전환: ng/dL, nmol/L
- 실측 검사값과 RMSE 비교
- 핵심 지표 자동 계산: Peak, Trough, Avg, Fluctuation, Max slope

### 2) 수술 계획
- 수술 전 중단/수술일/재개일 일정 반영
- 수술 모드 그래프 시각화
- VTE 위험도 및 기본 안전 체크
- 수술 그래프 기간 조절(기본: 재개 후 30일 이상 확인)

### 3) 안전성 분석
- 환자 요인(흡연, VTE 과거력, 편두통 등) 반영
- 모노테라피/골건강 위험/급격 변동 등 경고
- 상호작용 약물 선택 기반 체크
- 모니터링 체크리스트 제공

### 4) 보정(Calibration)
- 경로별 혈액검사 기록 입력
- 경로별 보정계수(calibration factor) 적용
- 보정 이력/현재 계수 시각화

### 5) 데이터 입출력
- JSON 내보내기: 사용자 입력 상태 전체(session state 스냅샷)
- JSON 가져오기: 세션 복원
- ICS 내보내기:
  - 모든 투여 약물 일정
  - 수술 중단/수술일/재개 일정 포함

### 6) 리포트(PDF)
- 상담/기록용 PDF 자동 생성
- 포함 항목:
  - 프로필
  - 프로토콜(A/B)
  - 시뮬레이션 요약 지표
  - 보정/검사 이력
  - 안전성 결과
  - 그래프
  - 면책문구
- 최신 스타일 적용:
  - 브랜드 헤더(로고 자동 탐색)
  - 카드형 섹션
  - 섹션 아이콘 배지
  - 페이지 푸터/페이지 번호

### 7) 랜딩/다국어(i18n)
- 동의 랜딩 + 온보딩 랜딩
- 랜딩에서 바로 언어 전환 가능
- KO/EN 모드에서 혼용 문구 최소화

### 8) 오프라인/EMR
- 로컬/오프라인 환경 감지 및 강제 오프라인 모드 토글
- 오프라인 모드에서 EMR DB 관리 기능 활성화
- 환자 DB JSON/CSV 관리

### 9) FAQ
- 4개 범주로 구조화된 FAQ
- 항목별 한 줄 요약 제공

---

## 화면 구성

### 사이드바
- 신체 정보
- 약물 추가/편집
- 환자 리스크 평가
- 설정(언어 선택, 오프라인 모드 강제)
- 하단 크레딧: `Ver 0.9.0-beta.1`

### 메인 탭
- 시뮬레이션
- 안전성
- 보정
- 수술
- 리포트
- FAQ
- (오프라인일 때) EMR


---

## 설치 및 실행 (v2)

### 요구 사항
- Node.js 20+

### 설치

```bash
npm install
npm --prefix frontend install
```

### 로컬 실행

프런트를 빌드한 뒤 Worker를 띄웁니다.

```bash
npm run dev
```

`http://localhost:8788`에서 열립니다. 프런트만 빠르게 고칠 때는
`npm --prefix frontend run dev`로 Vite 개발 서버(`:5173`)를 쓰면 `/api`가 프록시됩니다.

### 테스트

```bash
npm test        # Worker 단위 + Python 구현과의 parity 테스트
npm run typecheck
```

### 배포

```bash
npm run deploy
```

`androframe.jisong.dev`로 배포됩니다. custom domain 라우트라 첫 배포 때 wrangler가
DNS 레코드를 만듭니다.

---

## 설치 및 실행 (legacy Streamlit)

```bash
cd legacy/streamlit
pip install -r requirements.txt
streamlit run main.py
```

---

## 오프라인(.app) 빌드 (macOS, legacy)

legacy Streamlit 앱은 PyInstaller + pywebview로 macOS `.app` 번들을 만드는 구성을 썼습니다.
다만 빌드에 필요한 `AndroFrame.spec`과 `launcher.py`는 현재 저장소에 포함돼 있지 않아,
다시 빌드하려면 두 파일을 먼저 복원해야 합니다.

---

## 프로젝트 구조

```text
AndroFrame/
├── worker/
│   ├── src/
│   │   ├── index.ts        # Worker 엔트리. /api 라우팅 + 정적 자산 서빙
│   │   └── core/           # 약동학(pk), 약물 DB, 단위, 지표, 보정, 안전성 룰
│   └── tests/              # API 테스트 + Python 구현과의 parity 테스트
├── backend/                # 대조군 FastAPI 구현 (배포 안 함)
├── scripts/                # drugDb.ts / fixtures.json 생성기
├── frontend/
│   └── src/
│       ├── api/            # 백엔드 클라이언트
│       ├── pages/          # 시뮬레이션/안전/검증/보정/계획/파일/설정/FAQ
│       ├── store/          # zustand 프로젝트 상태
│       ├── i18n.ts         # KO/EN 문구
│       └── riskMessages.ts # 안전성 코드 → 문구
├── legacy/streamlit/       # 기존 Streamlit 앱 + 회귀 테스트
├── docs/v2_migration.md    # 전환 기록
└── wrangler.jsonc          # Cloudflare Workers 설정
```

---

## 주의

이 앱은 교육/의사결정 보조용 시뮬레이터이며 의료기기가 아닙니다.
실제 처방 변경, 수술 전후 계획, 위험도 판단은 반드시 의료진과 상의해야 합니다.

---

## 라이선스

MIT License
