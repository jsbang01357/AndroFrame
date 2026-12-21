from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes_health import router as health_router
from app.api.routes_project import router as project_router
from app.api.routes_report import router as report_router
from app.api.routes_safety import router as safety_router
from app.api.routes_simulation import router as simulation_router
from app.api.routes_validation import router as validation_router

APP_NAME = "AndroFrame"
APP_VERSION = "0.1.0"
ROOT_DIR = Path(__file__).resolve().parents[2]
FRONTEND_DIST_DIR = ROOT_DIR / "frontend" / "dist"

app = FastAPI(
    title=APP_NAME,
    version=APP_VERSION,
    description="AndroFrame React + FastAPI migration backend",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(simulation_router)
app.include_router(validation_router)
app.include_router(safety_router)
app.include_router(project_router)
app.include_router(report_router)

if FRONTEND_DIST_DIR.exists():
    frontend_assets_dir = FRONTEND_DIST_DIR / "assets"
    frontend_index_file = FRONTEND_DIST_DIR / "index.html"

    if frontend_assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=frontend_assets_dir), name="frontend-assets")

    @app.get("/", include_in_schema=False)
    async def serve_frontend_index() -> FileResponse:
        return FileResponse(frontend_index_file)

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_frontend_app(full_path: str) -> FileResponse:
        if full_path in {"api", "health", "docs", "redoc", "openapi.json"} or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")

        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        frontend_root = FRONTEND_DIST_DIR.resolve()
        try:
            candidate.relative_to(frontend_root)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail="Not found") from exc

        if candidate.is_file():
            return FileResponse(candidate)

        return FileResponse(frontend_index_file)
