"""Dashboard CRUD endpoints (/api/v1/dashboards)."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.errors import AppError
from app.database import get_db
from app.models.dashboard import Dashboard, Widget
from app.schemas.dashboard import (
    DashboardCreate,
    DashboardListItem,
    DashboardOut,
    DashboardUpdate,
)

router = APIRouter(prefix="/dashboards", tags=["dashboards"])


@router.get("", response_model=list[DashboardListItem])
async def list_dashboards(db: AsyncSession = Depends(get_db)) -> list[DashboardListItem]:
    """List all dashboards with widget counts."""
    stmt = (
        select(Dashboard, func.count(Widget.id).label("widget_count"))
        .outerjoin(Widget, Widget.dashboard_id == Dashboard.id)
        .group_by(Dashboard.id)
        .order_by(Dashboard.is_default.desc(), Dashboard.created_at.asc())
    )
    rows = (await db.execute(stmt)).all()
    return [
        DashboardListItem(
            id=dash.id,
            name=dash.name,
            description=dash.description,
            theme=dash.theme,
            is_default=dash.is_default,
            widget_count=count,
            created_at=dash.created_at,
            updated_at=dash.updated_at,
        )
        for dash, count in rows
    ]


@router.post("", response_model=DashboardOut, status_code=status.HTTP_201_CREATED)
async def create_dashboard(
    payload: DashboardCreate,
    db: AsyncSession = Depends(get_db),
) -> DashboardOut:
    """Create a new dashboard."""
    dashboard = Dashboard(
        name=payload.name,
        description=payload.description,
        theme=payload.theme,
        is_default=payload.is_default,
    )
    db.add(dashboard)
    await db.commit()
    await db.refresh(dashboard, attribute_names=["widgets"])
    return DashboardOut.model_validate(dashboard)


@router.get("/{dashboard_id}", response_model=DashboardOut)
async def get_dashboard(
    dashboard_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> DashboardOut:
    """Get a single dashboard with all its widgets."""
    stmt = (
        select(Dashboard)
        .options(selectinload(Dashboard.widgets))
        .where(Dashboard.id == dashboard_id)
    )
    dashboard = await db.scalar(stmt)
    if dashboard is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Dashboard not found", "DASHBOARD_NOT_FOUND")
    return DashboardOut.model_validate(dashboard)


@router.patch("/{dashboard_id}", response_model=DashboardOut)
async def update_dashboard(
    dashboard_id: uuid.UUID,
    payload: DashboardUpdate,
    db: AsyncSession = Depends(get_db),
) -> DashboardOut:
    """Partially update dashboard metadata or theme."""
    stmt = (
        select(Dashboard)
        .options(selectinload(Dashboard.widgets))
        .where(Dashboard.id == dashboard_id)
    )
    dashboard = await db.scalar(stmt)
    if dashboard is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Dashboard not found", "DASHBOARD_NOT_FOUND")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(dashboard, field, value)

    await db.commit()
    await db.refresh(dashboard, attribute_names=["widgets"])
    return DashboardOut.model_validate(dashboard)


@router.delete("/{dashboard_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_dashboard(
    dashboard_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a dashboard and cascade-delete its widgets."""
    dashboard = await db.get(Dashboard, dashboard_id)
    if dashboard is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Dashboard not found", "DASHBOARD_NOT_FOUND")
    await db.delete(dashboard)
    await db.commit()
