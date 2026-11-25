"""Custom HTTP exception supporting PulseForge standard ErrorEnvelope."""

from fastapi import HTTPException


class AppError(HTTPException):
    """HTTPException carrying a machine-readable error code."""

    def __init__(self, status_code: int, detail: str, code: str) -> None:
        super().__init__(status_code=status_code, detail=detail)
        self.code = code
