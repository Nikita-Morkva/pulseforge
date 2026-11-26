"""Aggregated API v1 router."""

from fastapi import APIRouter

from app.api.v1 import alerts, dashboards, metrics, reports, sources, widgets

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(dashboards.router)
api_v1_router.include_router(widgets.router)
api_v1_router.include_router(sources.router)
api_v1_router.include_router(metrics.router)
api_v1_router.include_router(metrics.ingest_router)
api_v1_router.include_router(alerts.router)
api_v1_router.include_router(reports.router)
