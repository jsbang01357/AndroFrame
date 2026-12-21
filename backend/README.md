# Backend

이 디렉터리는 AndroFrame v2용 FastAPI backend입니다.

## 현재 포함 내용

- `app/api/`
  - `/health`
  - `/api/drugs`
  - `/api/simulate`
  - `/api/validate`
  - `/api/analyte`
  - `/api/safety`, `/api/safety/reference`
  - `/api/project/validate`
  - `/api/report/pdf`
- `app/schemas/`
  - profile / regimen / lab / surgery / simulation / validation / safety / project / report
- `app/core/`
  - drug DB / PK / units / metrics / calibration / safety
- `app/services/`
  - simulation / validation / safety / project / report
- `app/tests/`
  - API와 core smoke test

## 현재 상태

- Python `3.12` 이상에서 동작합니다. `3.14`에서도 설치·테스트를 확인했습니다
  (`requirements.txt`의 핀을 범위로 완화해 두었습니다).
- `frontend/dist`가 존재하면 FastAPI가 정적 파일과 SPA fallback까지 함께 서빙합니다.
- Cloud Run 배포 시 frontend와 backend를 한 컨테이너로 묶는 구성을 기본값으로 사용합니다.

## 로컬 실행

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

## 테스트

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest app/tests -q
```
