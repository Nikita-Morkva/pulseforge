"""Application configuration via Pydantic Settings."""

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables or defaults."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "PulseForge API"
    APP_VERSION: str = "0.1.0"
    DATABASE_URL: str = "sqlite+aiosqlite:///./pulseforge.db"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    COLLECTOR_TICK_SEC: float = 1.0
    ENABLE_COLLECTOR: bool = True
    DEFAULT_Z_THRESHOLD: float = 2.5

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def _fallback_sqlite(cls, value: str | None) -> str:
        if not value or not value.strip():
            return "sqlite+aiosqlite:///./pulseforge.db"
        return value.strip()

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        """Return True when configured with a SQLite database URL."""
        return self.DATABASE_URL.startswith("sqlite")


settings = Settings()
