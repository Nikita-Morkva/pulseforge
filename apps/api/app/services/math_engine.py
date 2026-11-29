"""Deterministic NumPy-based mathematical and anomaly detection engine."""

from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

import numpy as np

EPSILON = 1e-9


def compute_ema(values: Sequence[float], period: int = 10) -> list[float]:
    """Compute Exponential Moving Average (EMA) over a numeric series.

    Args:
        values: Raw time-series observations.
        period: Smoothing window period N >= 1 (clamped to 1 if < 1).

    Returns:
        List of EMA values matching the length of ``values``.
    """
    if len(values) == 0:
        return []
    n = max(1, int(period))
    alpha = 2.0 / (n + 1)
    arr = np.asarray(values, dtype=np.float64)
    ema = np.empty_like(arr)
    ema[0] = arr[0]
    for idx in range(1, len(arr)):
        ema[idx] = alpha * arr[idx] + (1.0 - alpha) * ema[idx - 1]
    return [float(v) for v in ema]


def compute_z_scores(
    values: Sequence[float],
    window: int = 30,
    threshold: float = 2.5,
) -> tuple[list[float], list[bool], list[str]]:
    """Compute rolling Z-scores, anomaly flags, and severity classifications.

    Uses baseline window B_t = [x_{max(0, t-W)}, ..., x_{t-1}] (or [x_0] at t=0)
    with cold-start guard |B_t| >= 5 and division-by-zero epsilon = 1e-9.
    """
    n_points = len(values)
    if n_points == 0:
        return [], [], []

    w = max(1, int(window))
    arr = np.asarray(values, dtype=np.float64)
    z_scores: list[float] = []
    anomalies: list[bool] = []
    severities: list[str] = []

    for idx in range(n_points):
        baseline = arr[0:1] if idx == 0 else arr[max(0, idx - w) : idx]
        mu = float(np.mean(baseline))
        std = float(np.std(baseline))
        z_val = float((arr[idx] - mu) / max(std, EPSILON))
        abs_z = abs(z_val)
        is_anom = bool(abs_z > threshold and len(baseline) >= 5)

        if abs_z <= threshold:
            severity = "normal"
        elif abs_z <= threshold + 1.0:
            severity = "warning"
        else:
            severity = "critical"

        z_scores.append(round(z_val, 4))
        anomalies.append(is_anom)
        severities.append(severity)

    return z_scores, anomalies, severities


def compute_percentiles(values: Sequence[float]) -> dict[str, float]:
    """Compute linear-interpolated P50, P95, and P99 tail-latency percentiles."""
    if len(values) == 0:
        return {"p50": 0.0, "p95": 0.0, "p99": 0.0}
    arr = np.asarray(values, dtype=np.float64)
    p50, p95, p99 = np.percentile(arr, [50, 95, 99], method="linear")
    return {
        "p50": round(float(p50), 4),
        "p95": round(float(p95), 4),
        "p99": round(float(p99), 4),
    }


def compute_sla(points: Sequence[tuple[bool, int | None]]) -> float:
    """Compute SLA / Uptime percentage over (is_up, status_code) tuples."""
    total = len(points)
    if total == 0:
        return 100.0
    healthy = sum(
        1
        for is_up, status_code in points
        if is_up and (status_code is None or 200 <= status_code < 400)
    )
    return round((healthy / total) * 100.0, 4)


def compute_health_index(
    sla: float,
    p95_ms: float,
    anomaly_count: int,
    total_points: int,
    resource_utilization: float = 0.0,
    latency_target_ms: float = 100.0,
    latency_max_ms: float = 500.0,
) -> dict[str, Any]:
    """Compute composite Weighted System Health Index H in [0, 100]."""
    s_avail = max(0.0, min(100.0, float(sla)))
    denom = max(EPSILON, latency_max_ms - latency_target_ms)
    s_lat = 100.0 * max(0.0, 1.0 - max(0.0, p95_ms - latency_target_ms) / denom)
    r_anom = (anomaly_count / total_points) if total_points > 0 else 0.0
    s_anom = 100.0 * max(0.0, 1.0 - 5.0 * r_anom)
    s_res = max(0.0, min(100.0, 100.0 - float(resource_utilization)))

    h_raw = 0.40 * s_avail + 0.25 * s_lat + 0.20 * s_anom + 0.15 * s_res
    h = max(0.0, min(100.0, h_raw))

    if h >= 80.0:
        status = "healthy"
    elif h >= 50.0:
        status = "degraded"
    else:
        status = "critical"

    return {
        "health_index": round(h, 2),
        "status": status,
        "components": {
            "availability": round(s_avail, 2),
            "latency": round(s_lat, 2),
            "anomaly_rate": round(s_anom, 2),
            "saturation": round(s_res, 2),
        },
    }


def compute_forecast(
    values: Sequence[float],
    timestamps: Sequence[datetime],
    steps: int = 6,
) -> list[dict[str, Any]]:
    """Compute OLS linear trend forecast with 95% confidence band.

    Returns an empty list if fewer than 3 observations or ``steps <= 0``.
    """
    n = len(values)
    if n < 3 or steps <= 0 or len(timestamps) != n:
        return []

    y = np.asarray(values, dtype=float)
    x = np.arange(n, dtype=float)
    x_mean = float(np.mean(x))
    y_mean = float(np.mean(y))

    dx = x - x_mean
    dy = y - y_mean
    beta_1 = float(np.sum(dx * dy) / (np.sum(dx * dx) + EPSILON))
    beta_0 = y_mean - beta_1 * x_mean

    fitted = beta_0 + beta_1 * x
    residuals = y - fitted
    sigma_res = float(np.sqrt(np.sum(residuals * residuals) / max(1, n - 2)))

    deltas = [
        (timestamps[i] - timestamps[i - 1]).total_seconds()
        for i in range(1, n)
        if timestamps[i] > timestamps[i - 1]
    ]
    step_sec = float(np.median(deltas)) if deltas else 20.0
    last_ts = timestamps[-1]

    out: list[dict[str, Any]] = []
    for j in range(1, steps + 1):
        idx = float(n - 1 + j)
        y_hat = beta_0 + beta_1 * idx
        margin = 1.96 * sigma_res * float(np.sqrt(1.0 + j / n))
        out.append({
            "timestamp": last_ts + timedelta(seconds=step_sec * j),
            "value": round(y_hat, 3),
            "lower": round(y_hat - margin, 3),
            "upper": round(y_hat + margin, 3),
        })
    return out
