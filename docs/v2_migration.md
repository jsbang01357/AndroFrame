# AndroFrame v2 마이그레이션 노트

Streamlit 단일 앱을 **React(Vite + TypeScript) + FastAPI** 구조로 옮긴 작업 기록입니다.
기존 Streamlit 앱은 지우지 않고 `legacy/streamlit/`으로 옮겨 레퍼런스 겸 회귀 테스트용으로 남겼습니다.

## 구조

```
backend/          FastAPI (PK 계산, 안전성 룰 엔진, 검증, PDF 리포트)
frontend/         React 18 + Vite + TypeScript (zustand, recharts, react-router)
legacy/streamlit/ 기존 Streamlit 앱 전체 + 기존 회귀 테스트
Dockerfile        프런트 빌드 → FastAPI가 dist까지 함께 서빙 (단일 컨테이너)
cloudbuild.yaml   Cloud Run 배포 (서비스명 androframe)
```

## 포팅 기준

EstroFrame v2가 이미 같은 구조로 전환돼 있어 그 골격을 가져온 뒤,
트랜스남성(테스토스테론 단독) 도메인에 맞게 다시 채웠습니다.

- 농도 기준 단위: **ng/dL** (보조 단위 nmol/L, 1 ng/dL = 0.0347 nmol/L)
- 약물 DB: 테스토스테론 6종 (enanthate / cypionate / undecanoate 주사, 젤, 패치, 경구)
- 안전성 규칙은 프런트에 흩지 않고 **백엔드 `app/core/safety.py`** 한 곳으로 모았습니다.
  규칙이 Hct/Hb, 생식 관련 안내까지 포함해 복잡하고, 단위 테스트 대상이어야 하기 때문입니다.
  백엔드는 안정적인 **코드**(`risk_t_peak_high` 등)와 파라미터만 돌려주고,
  문구는 프런트 `src/riskMessages.ts`가 입힙니다. 문구는 legacy `i18n.json`에서 그대로 가져와
  임상 표현이 바뀌지 않도록 했습니다.

## PK 수치 동등성

`legacy/streamlit/analysis.py`와 새 `backend/app/core/pk.py`를 같은 입력으로 비교했습니다.

| 제형 | 최대 상대 오차 |
| --- | --- |
| Testosterone Enanthate (IM) | 0.0000% |
| Testosterone Cypionate (IM) | 0.0000% |
| Testosterone Gel 1% | 0.0000% |
| Testosterone Patch | 0.0000% |
| Testosterone Undecanoate (Long-acting IM) | 0.0000% |
| Oral Testosterone Undecanoate | **의도적으로 다름** (아래 참고) |

## 이관 중 수정한 버그

### 1. 경구 테스토스테론이 장기지속 주사 모델로 계산되던 문제

legacy의 depot 모델 판정은 약물 **이름만** 봤습니다.

```python
is_nebido = ("nebido" in name) or ("testosterone undecanoate" in name) or ...
```

`"Oral Testosterone Undecanoate".lower()`에도 `"testosterone undecanoate"`가 들어 있어,
경구 캡슐이 Nebido용 depot 2-compartment 모델로 계산됐습니다. 반감기 8시간짜리 경구 제형과
504시간짜리 depot 주사는 동태가 완전히 다릅니다.

새 코드는 **투여 경로가 Injection일 때만** depot 모델을 씁니다
(`backend/app/core/drug_db.py`의 `is_depot_undecanoate`).

### 2. trough/평균이 초기 상승 구간에 오염되던 문제

EstroFrame v2 백엔드의 `metrics.summary()`는 전체 배열의 단순 min/max를 썼습니다.
시뮬레이션은 농도 0에서 시작하므로 trough가 **항상 0**이 되고, 그 결과
"최저 농도가 목표 미만" / 골건강 경고가 상시 떠버립니다.

legacy `utils.calculate_stats()`는 첫 피크 ~ 마지막 피크 구간(유지기)에서만
trough/평균을 구합니다. 이 동작을 `backend/app/core/metrics.py`에 복원했고
(`steady_state_slice`), 회귀 테스트를 붙였습니다.

### 3. 공개 저장소에 들어 있던 개인 경로

PDF 폰트 탐색 경로에 특정 사용자 홈 경로가 하드코딩돼 있어 `Path.home()` 기반으로 바꿨습니다.

## 3단계: Cloudflare Workers로 이전

FastAPI/Cloud Run 대신 Cloudflare Workers 단일 Worker로 배포합니다.
jisong.dev, NeuroFrame과 스택이 같아지고, 컨테이너·콜드스타트·이미지 빌드가 사라집니다.

### 무엇을 옮겼나

`backend/app/core/`의 Python 모듈을 `worker/src/core/`의 TypeScript로 포팅했습니다.

| Python | TypeScript |
|---|---|
| `drug_db.py` | `drugDb.ts` (생성됨) |
| `pk.py` | `pk.ts` |
| `units.py` | `units.ts` |
| `metrics.py` | `metrics.ts` |
| `calibration.py` | `calibration.ts` |
| `safety.py` | `safety.ts` |
| `api/` + `services/` | `index.ts` |

numpy 사용처는 전부 `linspace`, `exp`, `clip`, `diff`, `searchsorted` 같은 초보적 연산이라
선형대수 없이 그대로 옮길 수 있었습니다. `linspace`는 numpy와 끝점 처리를 맞췄습니다.

### 드리프트 방지

- **`worker/src/core/drugDb.ts`는 생성 파일입니다.** `scripts/gen_drugdb.py`가
  `backend/app/core/drug_db.py`에서 뽑아냅니다. 직접 고치지 마세요.
- **parity 테스트가 두 구현을 대조합니다.** `scripts/gen_fixtures.py`가 Python 구현으로
  `worker/tests/fixtures.json`(PK 63케이스 / 안전성 6 / VTE 6)을 만들고,
  `worker/tests/parity.test.ts`가 TypeScript 결과를 **1e-9 상대오차**로 비교합니다.
  3개 체형 × 6개 제형(+병용) × 3가지 투여 패턴(중단/재개, 보정계수 포함)을 덮습니다.

`backend/`는 더 이상 배포되지 않고 이 대조군 역할만 합니다.

### PDF 리포트

reportlab은 Workers에서 못 돌고, 한글 폰트 NanumGothic.ttf는 4.5 MB라 Worker 스크립트에
번들할 수 없습니다. 대신 이미 있던 **인쇄용 HTML 리포트**를 주 경로로 삼고,
"PDF로 인쇄" 버튼이 그 리포트를 새 창에 띄워 브라우저 인쇄 대화상자를 엽니다
(`frontend/src/utils/reportHtmlFile.ts`의 `printHtmlReport`).
브라우저가 한글과 페이지 나눔을 처리하므로 폰트를 보낼 필요가 없고,
기존 서버 PDF 폴백(`utils/pdfFile.ts`, 비ASCII를 `?`로 떨구던 코드)은 삭제했습니다.

## 테스트

```bash
npm test                                              # 96 passed (API 20 + parity 76)
npm run typecheck                                     # worker + frontend
cd backend && .venv/bin/python -m pytest app/tests    # 40 passed (대조군)
```

Worker 실행 결과는 FastAPI와 수치가 같습니다. 주 1회 enanthate 100 mg 기준
peak 1329.9 / trough 589.2 / 평균 958.3 / 변동폭 77.3%로 양쪽이 일치합니다.

legacy 회귀 테스트는 자기 디렉터리에서 실행합니다(`streamlit` 설치 필요):

```bash
cd legacy/streamlit && python -m pytest tests/
```

## 남은 일

- Streamlit Cloud에 연결된 기존 배포를 어떻게 정리할지 결정 (현재 main은 Streamlit 앱)
- `androframe.jisong.dev` 커스텀 도메인 연결 (현재 wrangler.jsonc는 workers.dev만 설정)
- `backend/`를 언제까지 들고 갈지 — parity 대조군 가치가 떨어지면 삭제
- 번들 크기 798 kB — 라우트 단위 code splitting 여지
- EMR/ICS/프로젝트 JSON 라운드트립을 실제 legacy 파일로 재확인
