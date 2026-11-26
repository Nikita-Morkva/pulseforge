"""DataSource Pydantic v2 schemas."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

SourceType = Literal["http_probe", "simulated_host", "simulated_service", "local_host"]


class DataSourceCreate(BaseModel):
    """Payload to register a new data source."""

    name: str = Field(..., min_length=1, max_length=120)
    source_type: SourceType
    endpoint_url: str | None = Field(default=None, max_length=512)
    scrape_interval_sec: int = Field(default=5, ge=1, le=3600)
    is_active: bool = True
    metadata: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _validate_endpoint(self) -> "DataSourceCreate":
        if self.source_type == "http_probe" and not self.endpoint_url:
            raise ValueError("endpoint_url is required when source_type is 'http_probe'")
        return self


class DataSourceUpdate(BaseModel):
    """Payload to update an existing data source."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    endpoint_url: str | None = Field(default=None, max_length=512)
    scrape_interval_sec: int | None = Field(default=None, ge=1, le=3600)
    is_active: bool | None = None
    metadata: dict[str, Any] | None = None


class DataSourceOut(BaseModel):
    """Serialized data source with latest status."""

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: uuid.UUID
    name: str
    source_type: SourceType
    endpoint_url: str | None
    scrape_interval_sec: int
    is_active: bool
    metadata: dict[str, Any] = Field(default_factory=dict, validation_alias="metadata_")
    created_at: datetime
    latest_status: str = "unknown"
    latest_value: float | None = None


class ProbeResult(BaseModel):
    """Result of an ad-hoc HTTP probe or simulator tick."""

    source_id: uuid.UUID
    metric_name: str
    value: float
    is_up: bool
    status_code: int | None = None
    timestamp: datetime
