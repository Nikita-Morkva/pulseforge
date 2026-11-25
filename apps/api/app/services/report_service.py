"""Audit report generation service (JSON, CSV, and PDF via ReportLab)."""

import csv
import io
import json
from datetime import datetime, timedelta, timezone
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.alert import AlertEvent
from app.models.dashboard import Dashboard
from app.models.source import DataSource, MetricPoint
from app.services.collector import compute_system_health
from app.services.math_engine import compute_percentiles, compute_sla, compute_z_scores

TIME_RANGE_DELTAS = {
    "5m": timedelta(minutes=5),
    "15m": timedelta(minutes=15),
    "1h": timedelta(hours=1),
    "6h": timedelta(hours=6),
    "24h": timedelta(hours=24),
}


async def gather_report_data(
    session: AsyncSession,
    dashboard: Dashboard,
    time_range: str = "1h",
) -> dict[str, Any]:
    """Collect dashboard, health index, source stats, and recent alerts for export."""
    delta = TIME_RANGE_DELTAS.get(time_range, timedelta(hours=1))
    cutoff = datetime.now(timezone.utc) - delta

    health = await compute_system_health(session)
    sources = list((await session.scalars(select(DataSource))).all())
    source_summaries: list[dict[str, Any]] = []

    for src in sources:
        pts = list(
            (
                await session.scalars(
                    select(MetricPoint)
                    .where(MetricPoint.source_id == src.id, MetricPoint.timestamp >= cutoff)
                    .order_by(MetricPoint.timestamp.asc())
                )
            ).all()
        )
        vals = [p.value for p in pts]
        pcts = compute_percentiles(vals)
        sla = compute_sla([(p.is_up, p.status_code) for p in pts])
        _, anomalies, _ = compute_z_scores(vals)
        source_summaries.append({
            "source_id": str(src.id),
            "name": src.name,
            "source_type": src.source_type,
            "point_count": len(pts),
            "sla_percent": sla,
            "p50": pcts["p50"],
            "p95": pcts["p95"],
            "p99": pcts["p99"],
            "anomaly_count": sum(1 for flag in anomalies if flag),
        })

    alerts = list(
        (
            await session.scalars(
                select(AlertEvent).order_by(desc(AlertEvent.triggered_at)).limit(25)
            )
        ).all()
    )

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dashboard": {
            "id": str(dashboard.id),
            "name": dashboard.name,
            "theme": dashboard.theme,
            "widget_count": len(dashboard.widgets),
        },
        "time_range": time_range,
        "health": health,
        "sources": source_summaries,
        "recent_alerts": [
            {
                "id": str(a.id),
                "severity": a.severity,
                "message": a.message,
                "observed_value": a.observed_value,
                "acknowledged": a.acknowledged,
                "triggered_at": a.triggered_at.isoformat(),
            }
            for a in alerts
        ],
    }


def render_json_report(data: dict[str, Any]) -> bytes:
    """Serialize report payload to formatted UTF-8 JSON bytes."""
    return json.dumps(data, indent=2).encode("utf-8")


def render_csv_report(data: dict[str, Any]) -> bytes:
    """Render source telemetry summary and health index to CSV bytes."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["PulseForge Audit Report", data["dashboard"]["name"], data["generated_at"]])
    writer.writerow(["Health Index", data["health"]["health_index"], "Status", data["health"]["status"]])
    writer.writerow([])
    writer.writerow(["Source Name", "Type", "Points", "SLA %", "P50", "P95", "P99", "Anomalies"])
    for src in data["sources"]:
        writer.writerow([
            src["name"],
            src["source_type"],
            src["point_count"],
            src["sla_percent"],
            src["p50"],
            src["p95"],
            src["p99"],
            src["anomaly_count"],
        ])
    return buf.getvalue().encode("utf-8")


def render_pdf_report(data: dict[str, Any]) -> bytes:
    """Render a structured PDF audit report using ReportLab."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, title="PulseForge Audit Report")
    styles = getSampleStyleSheet()
    elements: list[Any] = []

    elements.append(Paragraph(f"PulseForge Audit Report — {data['dashboard']['name']}", styles["Title"]))
    elements.append(Paragraph(f"Generated: {data['generated_at']} | Window: {data['time_range']}", styles["Normal"]))
    elements.append(Spacer(1, 12))

    health = data["health"]
    elements.append(
        Paragraph(
            f"System Health Index: <b>{health['health_index']}</b> ({health['status'].upper()})",
            styles["Heading2"],
        )
    )
    elements.append(Spacer(1, 8))

    table_data = [["Source", "Type", "Points", "SLA %", "P50", "P95", "P99", "Anomalies"]]
    for src in data["sources"]:
        table_data.append([
            src["name"],
            src["source_type"],
            str(src["point_count"]),
            f"{src['sla_percent']:.2f}%",
            f"{src['p50']:.2f}",
            f"{src['p95']:.2f}",
            f"{src['p99']:.2f}",
            str(src["anomaly_count"]),
        ])

    table = Table(table_data, repeatRows=1)
    table.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("PADDING", (0, 0), (-1, -1), 5),
        ])
    )
    elements.append(table)
    doc.build(elements)
    return buf.getvalue()
