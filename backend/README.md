# Backend (reference implementation)

> **배포에 쓰이지 않습니다.** AndroFrame v2는 Cloudflare Workers(`worker/`)로 배포되며,
> 런타임 로직은 전부 TypeScript로 포팅돼 있습니다.

이 디렉터리는 Streamlit → 웹앱 전환 과정에서 먼저 작성한 FastAPI 구현으로,
지금은 **대조군**으로만 남겨둡니다.

## 왜 남겨두나

1. `worker/tests/fixtures.json`을 여기서 생성합니다. Worker의 parity 테스트는
   이 Python 구현이 낸 값과 TypeScript 결과를 1e-9 상대오차로 비교합니다.
2. Streamlit(`legacy/streamlit/`) → Python → TypeScript 세 단계의 수치가
   일치한다는 것을 보이는 기록입니다.

## 실행 / 테스트

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m pytest app/tests        # 40 passed
```

## fixture 재생성

임상 로직(약물 DB, 임계값, 룰)을 바꿀 때는 **TypeScript(`worker/src/core/`)가
배포되는 쪽**이므로 그쪽을 먼저 고치세요. Python 쪽을 함께 고쳤다면 아래를 돌려
fixture를 갱신하고 parity 테스트를 다시 통과시켜야 합니다.

```bash
backend/.venv/bin/python -I scripts/gen_fixtures.py   # worker/tests/fixtures.json
backend/.venv/bin/python -I scripts/gen_drugdb.py     # worker/src/core/drugDb.ts
npx vitest run
```

`worker/src/core/drugDb.ts`는 `backend/app/core/drug_db.py`에서 생성되는 파일이라
직접 수정하지 말고 Python 쪽을 고친 뒤 재생성하세요.

## 서버 PDF 리포트

`app/services/report_service.py`의 reportlab 기반 PDF는 Workers에서 동작하지 않아
v2에서는 쓰지 않습니다. 대신 프런트가 인쇄용 HTML을 만들고 브라우저 인쇄 대화상자로
PDF를 저장합니다(`frontend/src/utils/reportHtmlFile.ts`).
