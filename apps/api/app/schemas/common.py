"""Shared error envelope schema."""

from datetime import datetime, timezone

from pydantic import BaseModel, Field


class ErrorEnvelope(BaseModel):
    """Standard 4xx/5xx error payload."""

    detail: str
    code: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
