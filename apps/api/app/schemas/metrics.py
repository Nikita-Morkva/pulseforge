"""Metrics query and spike injection Pydantic v2 schemas."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class MathTransformConfig(BaseModel):
    """Math pipeline transformation parameters."""

    type: Literal["raw", "ema", "ema_zscore"] = "ema_zscore"
    ema_period: int = Field(default=10, ge=1, le=200)
    z_threshold: float = Field(default=2.5, ge=1.5, le=3.5)
    z_window: int = Field(default=30, ge=5, le=500)


class MetricQueryRequest(BaseModel):
    """Request payload for querying and transforming time-series metrics."""

    source_id: uuid.UUID
    metric_name: str = Field(..., min_length=1, max_length=64)
    time_range: Literal["5m", "15m", "1h", "6h", "24h"] = "15m"
    math_transform: MathTransformConfig = Field(default_factory=MathTransformConfig)
    forecast_steps: int = Field(default=6, ge=0, le=24)


class MetricQueryPoint(BaseModel):
    """Single evaluated telemetry point."""

    timestamp: datetime
    value: float
    ema: float
    z_score: float
    is_anomaly: bool
    is_up: bool


class MetricQuerySummary(BaseModel):
    """Aggregated statistical summary for the queried window."""

    latest_value: float
    latest_ema: float
    latest_z_score: float
    p50: float
    p95: float
    p99: float
    sla_percent: float
    anomaly_count: int


class ForecastPoint(BaseModel):
    """Single OLS linear trend forecast point with 95% confidence band."""

    timestamp: datetime
    value: float
    lower: float
    upper: float


class MetricQueryResponse(BaseModel):
    """Response payload for POST /api/v1/metrics/query."""

    source_id: uuid.UUID
    metric_name: str
    summary: MetricQuerySummary
    points: list[MetricQueryPoint]
    forecast: list[ForecastPoint] = Field(default_factory=list)


class InjectSpikeRequest(BaseModel):
    """Request payload for synthetic anomaly spike injection."""

    source_id: uuid.UUID
    metric_name: str = Field(..., min_length=1, max_length=64)
    magnitude_multiplier: float = Field(default=3.5, ge=1.1, le=20.0)
    duration_points: int = Field(default=3, ge=1, le=20)


class InjectSpikeResponse(BaseModel):
    """Response payload after injecting a synthetic spike."""

    injected_points: int
    peak_value: float
    triggered_alerts: int
    message: str


class MetricIngestRequest(BaseModel):
    """External push ingestion payload for POST /api/v1/ingest."""

    source_id: uuid.UUID
    metric_name: str = Field(..., min_length=1, max_length=64)
    value: float
    is_up: bool = True


class MetricIngestResponse(BaseModel):
    """Response payload after ingesting an external metric point."""

    point_id: int
    source_id: uuid.UUID
    metric_name: str
    value: float
    is_up: bool
    timestamp: datetime
    triggered_alerts: int
