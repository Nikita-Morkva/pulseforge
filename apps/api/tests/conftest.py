"""Pytest fixtures for isolated async SQLite DB and FastAPI test client."""

from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
import pytest_asyncio
from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app import database
from app.api import ws as ws_module
from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.services.seed import seed_demo_data


@pytest_asyncio.fixture()
async def test_session_factory(tmp_path: Path) -> AsyncGenerator[async_sessionmaker[AsyncSession], None]:
    """Create a fresh temporary SQLite database per test function."""
    db_path = tmp_path / "test_pulseforge.db"
    test_url = f"sqlite+aiosqlite:///{db_path}"
    test_engine = database.create_engine_for_url(test_url)
    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with session_factory() as session:
        await seed_demo_data(session)

    yield session_factory

    await test_engine.dispose()


@pytest_asyncio.fixture()
async def client(
    test_session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> AsyncGenerator[AsyncClient, None]:
    """Provide an AsyncClient wired to the isolated test DB."""
    monkeypatch.setattr(settings, "ENABLE_COLLECTOR", False)
    monkeypatch.setattr(database, "async_session_factory", test_session_factory)
    monkeypatch.setattr(ws_module, "async_session_factory", test_session_factory)

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with test_session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client
    app.dependency_overrides.clear()


@pytest.fixture()
def sync_client(
    test_session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> TestClient:
    """Provide a synchronous TestClient for WebSocket testing."""
    monkeypatch.setattr(settings, "ENABLE_COLLECTOR", False)
    monkeypatch.setattr(database, "async_session_factory", test_session_factory)
    monkeypatch.setattr(ws_module, "async_session_factory", test_session_factory)

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with test_session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as tc:
        yield tc
    app.dependency_overrides.clear()
