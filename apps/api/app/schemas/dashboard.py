"""Dashboard and Widget Pydantic v2 schemas."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

WidgetType = Literal[
    "timeseries",
    "kpi_gauge",
    "bar_distribution",
    "topology_graph",
    "alert_feed",
    "sla_summary",
]


class WidgetBase(BaseModel):
    """Shared widget fields."""

    title: str = Field(..., min_length=1, max_length=120)
    widget_type: WidgetType
    layout: dict[str, Any]
    config: dict[str, Any] = Field(default_factory=dict)


class WidgetCreate(WidgetBase):
    """Payload to create a widget on a dashboard."""

    dashboard_id: uuid.UUID


class WidgetUpdate(BaseModel):
    """Payload to partially update a widget."""

    title: str | None = Field(default=None, min_length=1, max_length=120)
    widget_type: WidgetType | None = None
    layout: dict[str, Any] | None = None
    config: dict[str, Any] | None = None


class WidgetOut(WidgetBase):
    """Serialized widget response."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    dashboard_id: uuid.UUID
    created_at: datetime
    updated_at: datetime


class BatchLayoutItem(BaseModel):
    """Single widget coordinate item for batch layout updates."""

    id: uuid.UUID
    x: int = Field(..., ge=0)
    y: int = Field(..., ge=0)
    w: int = Field(..., ge=1)
    h: int = Field(..., ge=1)


class BatchLayoutRequest(BaseModel):
    """Atomic batch layout update payload."""

    dashboard_id: uuid.UUID
    items: list[BatchLayoutItem] = Field(..., min_length=1)


class DashboardCreate(BaseModel):
    """Payload to create a dashboard."""

    name: str = Field(..., min_length=1, max_length=120)
    description: str | None = None
    theme: str = Field(default="mission-control-dark", max_length=32)
    is_default: bool = False


class DashboardUpdate(BaseModel):
    """Payload to partially update a dashboard."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = None
    theme: str | None = Field(default=None, max_length=32)
    is_default: bool | None = None


class DashboardListItem(BaseModel):
    """Dashboard summary with widget count."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    theme: str
    is_default: bool
    widget_count: int = 0
    created_at: datetime
    updated_at: datetime


class DashboardOut(BaseModel):
    """Full dashboard response including widgets."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    theme: str
    is_default: bool
    created_at: datetime
    updated_at: datetime
    widgets: list[WidgetOut] = Field(default_factory=list)
