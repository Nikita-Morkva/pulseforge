"""Alert rules and alert events endpoints (/api/v1/alerts)."""

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppError
from app.database import get_db
from app.models.alert import AlertEvent, AlertRule
from app.models.source import DataSource
from app.schemas.alert import (
    AlertEventOut,
    AlertRuleCreate,
    AlertRuleOut,
    AlertRuleUpdate,
)

router = APIRouter(prefix="/alerts", tags=["alerts"])


@router.get("/rules", response_model=list[AlertRuleOut])
async def list_alert_rules(db: AsyncSession = Depends(get_db)) -> list[AlertRuleOut]:
    """List all configured alert rules."""
    rules = list((await db.scalars(select(AlertRule).order_by(AlertRule.created_at.asc()))).all())
    return [AlertRuleOut.model_validate(r) for r in rules]


@router.post("/rules", response_model=AlertRuleOut, status_code=status.HTTP_201_CREATED)
async def create_alert_rule(
    payload: AlertRuleCreate,
    db: AsyncSession = Depends(get_db),
) -> AlertRuleOut:
    """Create a new alert rule attached to a data source."""
    source = await db.get(DataSource, payload.source_id)
    if source is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Data source not found", "SOURCE_NOT_FOUND")

    rule = AlertRule(
        source_id=payload.source_id,
        name=payload.name,
        metric_name=payload.metric_name,
        condition_type=payload.condition_type,
        threshold_value=payload.threshold_value,
        severity=payload.severity,
        is_enabled=payload.is_enabled,
    )
    db.add(rule)
    await db.commit()
    await db.refresh(rule)
    return AlertRuleOut.model_validate(rule)


@router.patch("/rules/{rule_id}", response_model=AlertRuleOut)
async def update_alert_rule(
    rule_id: uuid.UUID,
    payload: AlertRuleUpdate,
    db: AsyncSession = Depends(get_db),
) -> AlertRuleOut:
    """Toggle is_enabled or update threshold/severity of an alert rule."""
    rule = await db.get(AlertRule, rule_id)
    if rule is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Alert rule not found", "ALERT_RULE_NOT_FOUND")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(rule, field, value)

    await db.commit()
    await db.refresh(rule)
    return AlertRuleOut.model_validate(rule)


@router.delete("/rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_alert_rule(
    rule_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete an alert rule and its associated events."""
    rule = await db.get(AlertRule, rule_id)
    if rule is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Alert rule not found", "ALERT_RULE_NOT_FOUND")
    await db.delete(rule)
    await db.commit()


@router.get("/events", response_model=list[AlertEventOut])
async def list_alert_events(
    limit: int = Query(default=50, ge=1, le=200),
    acknowledged: bool | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[AlertEventOut]:
    """List recent alert events with optional acknowledgement filter."""
    stmt = select(AlertEvent).order_by(desc(AlertEvent.triggered_at)).limit(limit)
    if acknowledged is not None:
        stmt = stmt.where(AlertEvent.acknowledged.is_(acknowledged))
    events = list((await db.scalars(stmt)).all())
    return [AlertEventOut.model_validate(e) for e in events]


@router.post("/events/{event_id}/acknowledge", response_model=AlertEventOut)
async def acknowledge_alert_event(
    event_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> AlertEventOut:
    """Mark an alert event as acknowledged."""
    event = await db.get(AlertEvent, event_id)
    if event is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Alert event not found", "ALERT_EVENT_NOT_FOUND")
    event.acknowledged = True
    await db.commit()
    await db.refresh(event)
    return AlertEventOut.model_validate(event)
