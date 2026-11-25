"""DataSource CRUD and ad-hoc probe endpoints (/api/v1/sources)."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppError
from app.database import get_db
from app.models.source import DataSource, MetricPoint
from app.schemas.source import (
    DataSourceCreate,
    DataSourceOut,
    DataSourceUpdate,
    ProbeResult,
)
from app.services.collector import probe_source_once

router = APIRouter(prefix="/sources", tags=["sources"])


async def _serialize_source(db: AsyncSession, source: DataSource) -> DataSourceOut:
    latest = await db.scalar(
        select(MetricPoint)
        .where(MetricPoint.source_id == source.id)
        .order_by(desc(MetricPoint.timestamp), desc(MetricPoint.id))
        .limit(1)
    )
    out = DataSourceOut.model_validate(source)
    if latest is not None:
        out.latest_status = "up" if latest.is_up else "down"
        out.latest_value = latest.value
    return out


@router.get("", response_model=list[DataSourceOut])
async def list_sources(db: AsyncSession = Depends(get_db)) -> list[DataSourceOut]:
    """List all configured data sources with their latest status."""
    sources = list((await db.scalars(select(DataSource).order_by(DataSource.created_at.asc()))).all())
    return [await _serialize_source(db, src) for src in sources]


@router.post("", response_model=DataSourceOut, status_code=status.HTTP_201_CREATED)
async def create_source(
    payload: DataSourceCreate,
    db: AsyncSession = Depends(get_db),
) -> DataSourceOut:
    """Register a new simulated or HTTP probe data source."""
    existing = await db.scalar(select(DataSource).where(DataSource.name == payload.name))
    if existing is not None:
        raise AppError(status.HTTP_409_CONFLICT, "DataSource name already exists", "SOURCE_EXISTS")

    source = DataSource(
        name=payload.name,
        source_type=payload.source_type,
        endpoint_url=payload.endpoint_url,
        scrape_interval_sec=payload.scrape_interval_sec,
        is_active=payload.is_active,
        metadata_=payload.metadata,
    )
    db.add(source)
    await db.commit()
    await db.refresh(source)
    return await _serialize_source(db, source)


@router.patch("/{source_id}", response_model=DataSourceOut)
async def update_source(
    source_id: uuid.UUID,
    payload: DataSourceUpdate,
    db: AsyncSession = Depends(get_db),
) -> DataSourceOut:
    """Update data source configuration."""
    source = await db.get(DataSource, source_id)
    if source is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Data source not found", "SOURCE_NOT_FOUND")

    data = payload.model_dump(exclude_unset=True)
    if "metadata" in data:
        source.metadata_ = data.pop("metadata")
    for field, value in data.items():
        setattr(source, field, value)

    await db.commit()
    await db.refresh(source)
    return await _serialize_source(db, source)


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_source(
    source_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a data source and cascade-delete its metrics and rules."""
    source = await db.get(DataSource, source_id)
    if source is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Data source not found", "SOURCE_NOT_FOUND")
    await db.delete(source)
    await db.commit()


@router.post("/{source_id}/probe", response_model=list[ProbeResult])
async def trigger_probe(
    source_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> list[ProbeResult]:
    """Trigger an immediate ad-hoc HTTP probe or simulator tick."""
    source = await db.get(DataSource, source_id)
    if source is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Data source not found", "SOURCE_NOT_FOUND")

    points = await probe_source_once(db, source)
    await db.commit()
    return [
        ProbeResult(
            source_id=p.source_id,
            metric_name=p.metric_name,
            value=p.value,
            is_up=p.is_up,
            status_code=p.status_code,
            timestamp=p.timestamp,
        )
        for p in points
    ]
