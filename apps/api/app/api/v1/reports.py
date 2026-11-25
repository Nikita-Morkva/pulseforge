"""Audit report export endpoint (/api/v1/reports/export)."""

import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.errors import AppError
from app.database import get_db
from app.models.dashboard import Dashboard
from app.services.report_service import (
    gather_report_data,
    render_csv_report,
    render_json_report,
    render_pdf_report,
)

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/export")
async def export_report(
    dashboard_id: uuid.UUID = Query(...),
    format: Literal["pdf", "csv", "json"] = Query(default="json"),
    time_range: Literal["5m", "15m", "1h", "6h", "24h"] = Query(default="1h"),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Generate and download a PDF, CSV, or JSON audit report."""
    stmt = (
        select(Dashboard)
        .options(selectinload(Dashboard.widgets))
        .where(Dashboard.id == dashboard_id)
    )
    dashboard = await db.scalar(stmt)
    if dashboard is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Dashboard not found", "DASHBOARD_NOT_FOUND")

    data = await gather_report_data(db, dashboard, time_range=time_range)
    ts_slug = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    if format == "json":
        content = render_json_report(data)
        media_type = "application/json"
    elif format == "csv":
        content = render_csv_report(data)
        media_type = "text/csv"
    else:
        content = render_pdf_report(data)
        media_type = "application/pdf"

    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="pulseforge-audit-{ts_slug}.{format}"'
        },
    )
