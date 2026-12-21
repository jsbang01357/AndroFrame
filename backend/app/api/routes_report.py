from __future__ import annotations

from fastapi import APIRouter, Response

from app.schemas.report import ReportPdfRequest
from app.services.report_service import create_report_pdf

router = APIRouter(prefix="/api/report", tags=["report"])


@router.post("/pdf")
def generate_pdf_report(payload: ReportPdfRequest) -> Response:
    pdf_bytes = create_report_pdf(payload)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="androframe-report.pdf"'},
    )
