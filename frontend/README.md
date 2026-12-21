# Frontend

이 디렉터리는 EstroFrame v2 alpha용 React + TypeScript frontend입니다.

## 현재 포함 내용

- React Router 기반 페이지 구조
- Zustand project store
- backend `/health`, `/api/drugs`, `/api/simulate`, `/api/validate`, `/api/project/validate` 연동 client
- Simulator / Validation / Calibration / Surgery / Settings 기본 페이지
- project JSON import/export

## API 연결 방식

- 기본값은 same-origin입니다.
- Cloud Run 배포에서는 FastAPI가 `frontend/dist`를 함께 서빙하므로 별도 `VITE_API_BASE_URL` 없이 `/api/*`를 호출합니다.
- 로컬 개발에서는 Vite dev server가 `/health`, `/api/*` 요청을 backend로 proxy합니다.

## 환경 변수

예시는 [frontend/.env.example](/Users/jsbang/Developer/01_Medical_Engineering/02_EstroFrame/01_Estroframe/frontend/.env.example)에 있습니다.

- `VITE_API_BASE_URL`
  - 비워두면 same-origin
  - 별도 backend URL을 강제로 쓸 때만 설정
- `VITE_PROXY_TARGET`
  - 로컬 개발용 proxy 대상
  - 기본값: `http://127.0.0.1:8000`

## 실행

```bash
cd frontend
npm install
npm run dev
```

## 현재 검증 상태

- `npm run build` 통과
- Cloud Run용 컨테이너에서는 backend와 same-origin으로 동작하도록 조정 완료
- 번들 경고: 현재 main chunk가 커서 이후 code splitting 여지가 있음
