"""Unit tests for the NumPy Math & Anomaly Detection Engine (03-math-model.md)."""

import math
from datetime import datetime, timedelta, timezone

from app.services.math_engine import (
    compute_ema,
    compute_forecast,
    compute_health_index,
    compute_percentiles,
    compute_sla,
    compute_z_scores,
)


def test_compute_ema_spec_example() -> None:
    """Acceptance Criterion 1: compute_ema([10, 20, 30], period=3) -> [10.0, 15.0, 22.5]."""
    result = compute_ema([10.0, 20.0, 30.0], period=3)
    assert len(result) == 3
    assert math.isclose(result[0], 10.0, rel_tol=1e-6)
    assert math.isclose(result[1], 15.0, rel_tol=1e-6)
    assert math.isclose(result[2], 22.5, rel_tol=1e-6)


def test_compute_ema_edge_cases() -> None:
    """Empty series returns [] and period < 1 clamps to 1."""
    assert compute_ema([]) == []
    assert compute_ema([5.0, 12.0, 9.0], period=0) == [5.0, 12.0, 9.0]


def test_compute_z_scores_constant_array() -> None:
    """Acceptance Criterion 2: constant array produces 0.0 without NaN or ZeroDivisionError."""
    z_scores, anomalies, severities = compute_z_scores([50.0] * 20, window=30, threshold=2.5)
    assert len(z_scores) == 20
    assert all(z == 0.0 for z in z_scores)
    assert all(not flag for flag in anomalies)
    assert all(sev == "normal" for sev in severities)


def test_compute_z_scores_monotonic_threshold_and_cold_start() -> None:
    """Acceptance Criterion 3: lowering sigma from 3.0 to 1.5 increases/preserves anomalies."""
    series = [100.0, 102.0, 98.0, 101.0, 99.0, 100.0, 101.0, 115.0, 100.0, 160.0]
    _, anom_high, _ = compute_z_scores(series, window=30, threshold=3.0)
    _, anom_low, _ = compute_z_scores(series, window=30, threshold=1.5)

    assert sum(anom_low) >= sum(anom_high)
    assert not any(anom_low[:5])  # Cold-start guard |B_t| >= 5


def test_compute_percentiles() -> None:
    """Percentiles handle empty series and linear interpolation."""
    assert compute_percentiles([]) == {"p50": 0.0, "p95": 0.0, "p99": 0.0}
    pcts = compute_percentiles([10.0, 20.0, 30.0, 40.0, 50.0])
    assert pcts["p50"] == 30.0
    assert pcts["p95"] > pcts["p50"]
    assert pcts["p99"] >= pcts["p95"]


def test_compute_sla() -> None:
    """SLA counts only is_up=True with null or 2xx/3xx status_code."""
    assert compute_sla([]) == 100.0
    points = [
        (True, 200),
        (True, 301),
        (True, None),
        (True, 500),
        (False, 200),
    ]
    assert math.isclose(compute_sla(points), 60.0, rel_tol=1e-6)


def test_compute_health_index_worked_example() -> None:
    """Section 3 Worked Numerical Example: H == 82.35 (healthy)."""
    res = compute_health_index(
        sla=99.0,
        p95_ms=200.0,
        anomaly_count=1,
        total_points=20,
        resource_utilization=40.0,
    )
    assert math.isclose(res["health_index"], 82.35, rel_tol=1e-4)
    assert res["status"] == "healthy"
    assert res["components"]["latency"] == 75.0
    assert res["components"]["anomaly_rate"] == 75.0
    assert res["components"]["saturation"] == 60.0


def test_compute_health_index_bands_and_clamping() -> None:
    """Verify degraded, critical, and [0, 100] clamping."""
    degraded = compute_health_index(sla=80.0, p95_ms=350.0, anomaly_count=2, total_points=20, resource_utilization=70.0)
    assert 50.0 <= degraded["health_index"] < 80.0
    assert degraded["status"] == "degraded"

    critical = compute_health_index(sla=10.0, p95_ms=900.0, anomaly_count=10, total_points=20, resource_utilization=95.0)
    assert 0.0 <= critical["health_index"] < 50.0
    assert critical["status"] == "critical"


def test_compute_forecast_linear_trend_and_edge_cases() -> None:
    """Verify OLS linear trend forecasting and 95% confidence bounds."""
    base = datetime(2026, 1, 1, tzinfo=timezone.utc)
    ts = [base + timedelta(seconds=20 * i) for i in range(5)]
    assert compute_forecast([10.0, 20.0], ts[:2], steps=4) == []
    assert compute_forecast([10.0, 20.0, 30.0, 40.0, 50.0], ts, steps=0) == []

    fc = compute_forecast([10.0, 20.0, 30.0, 40.0, 50.0], ts, steps=3)
    assert len(fc) == 3
    assert math.isclose(fc[0]["value"], 60.0, abs_tol=1e-2)
    assert math.isclose(fc[1]["value"], 70.0, abs_tol=1e-2)
    assert math.isclose(fc[2]["value"], 80.0, abs_tol=1e-2)
    assert fc[0]["timestamp"] == ts[-1] + timedelta(seconds=20)
    assert fc[0]["lower"] <= fc[0]["value"] <= fc[0]["upper"]
