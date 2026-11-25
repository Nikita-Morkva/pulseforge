"""AlertRule and AlertEvent Pydantic v2 schemas."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ConditionType = Literal["gt", "lt", "z_score_gt", "downtime"]
SeverityLevel = Literal["info", "warning", "critical"]


class AlertRuleCreate(BaseModel):
    """Payload to create an alert rule."""

    source_id: uuid.UUID
    name: str = Field(..., min_length=1, max_length=120)
    metric_name: str = Field(..., min_length=1, max_length=64)
    condition_type: ConditionType
    threshold_value: float
    severity: SeverityLevel = "warning"
    is_enabled: bool = True


class AlertRuleUpdate(BaseModel):
    """Payload to update an alert rule."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    threshold_value: float | None = None
    severity: SeverityLevel | None = None
    is_enabled: bool | None = None


class AlertRuleOut(BaseModel):
    """Serialized alert rule."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_id: uuid.UUID
    name: str
    metric_name: str
    condition_type: ConditionType
    threshold_value: float
    severity: SeverityLevel
    is_enabled: bool
    created_at: datetime


class AlertEventOut(BaseModel):
    """Serialized alert event."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    rule_id: uuid.UUID
    severity: SeverityLevel
    message: str
    observed_value: float
    acknowledged: bool
    triggered_at: datetime
    resolved_at: datetime | None = None
