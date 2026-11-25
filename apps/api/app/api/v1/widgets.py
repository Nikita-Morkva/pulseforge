"""Widget CRUD and batch layout endpoints (/api/v1/widgets)."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppError
from app.database import get_db
from app.models.dashboard import Dashboard, Widget
from app.schemas.dashboard import (
    BatchLayoutRequest,
    WidgetCreate,
    WidgetOut,
    WidgetUpdate,
)

router = APIRouter(prefix="/widgets", tags=["widgets"])


@router.post("", response_model=WidgetOut, status_code=status.HTTP_201_CREATED)
async def create_widget(
    payload: WidgetCreate,
    db: AsyncSession = Depends(get_db),
) -> WidgetOut:
    """Add a new widget to an existing dashboard."""
    dashboard = await db.get(Dashboard, payload.dashboard_id)
    if dashboard is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Dashboard not found", "DASHBOARD_NOT_FOUND")

    widget = Widget(
        dashboard_id=payload.dashboard_id,
        title=payload.title,
        widget_type=payload.widget_type,
        layout=payload.layout,
        config=payload.config,
    )
    db.add(widget)
    await db.commit()
    await db.refresh(widget)
    return WidgetOut.model_validate(widget)


@router.patch("/batch-layout", response_model=list[WidgetOut])
async def batch_update_layout(
    payload: BatchLayoutRequest,
    db: AsyncSession = Depends(get_db),
) -> list[WidgetOut]:
    """Atomically persist react-grid-layout coordinates for multiple widgets."""
    item_map = {item.id: item for item in payload.items}
    stmt = select(Widget).where(
        Widget.dashboard_id == payload.dashboard_id,
        Widget.id.in_(list(item_map.keys())),
    )
    widgets = list((await db.scalars(stmt)).all())
    if len(widgets) != len(item_map):
        raise AppError(status.HTTP_404_NOT_FOUND, "One or more widgets not found", "WIDGET_NOT_FOUND")

    for widget in widgets:
        coords = item_map[widget.id]
        updated_layout = dict(widget.layout)
        updated_layout.update({"x": coords.x, "y": coords.y, "w": coords.w, "h": coords.h})
        widget.layout = updated_layout

    await db.commit()
    for widget in widgets:
        await db.refresh(widget)
    return [WidgetOut.model_validate(w) for w in widgets]


@router.patch("/{widget_id}", response_model=WidgetOut)
async def update_widget(
    widget_id: uuid.UUID,
    payload: WidgetUpdate,
    db: AsyncSession = Depends(get_db),
) -> WidgetOut:
    """Update widget title, type, layout, or Visual Pipeline config."""
    widget = await db.get(Widget, widget_id)
    if widget is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Widget not found", "WIDGET_NOT_FOUND")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(widget, field, value)

    await db.commit()
    await db.refresh(widget)
    return WidgetOut.model_validate(widget)


@router.delete("/{widget_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_widget(
    widget_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> None:
    """Remove a widget from its dashboard."""
    widget = await db.get(Widget, widget_id)
    if widget is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Widget not found", "WIDGET_NOT_FOUND")
    await db.delete(widget)
    await db.commit()
