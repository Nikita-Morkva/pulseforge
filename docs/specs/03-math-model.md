# 03 — Mathematical & Anomaly Detection Model (`PulseForge`)

> **Status**: Approved Baseline  
> **Scope**: Exact mathematical formulas, edge-case guards, and NumPy implementation contracts for `apps/api/app/services/math_engine.py`.

---

## 1. Purpose & Scope

PulseForge includes a deterministic, vectorized mathematical engine built on **NumPy**. It transforms raw time-series telemetry $X = [x_0, x_1, \dots, x_{n-1}]$ into smoothed trends, statistical anomaly flags, tail-latency percentiles, SLA compliance metrics, and a composite System Health Index $H \in [0, 100]$.

---

## 2. Mathematical Formulations

### 2.1 Exponential Moving Average (EMA)
EMA smooths high-frequency telemetry noise while giving higher weight to recent observations.

Given smoothing window period $N \in \mathbb{Z}_{\ge 1}$ (default $N = 10$):
$$\alpha = \frac{2}{N + 1}$$

Recurrence relation for $t = 0, 1, \dots, n-1$:
$$\text{EMA}_0 = x_0$$
$$\text{EMA}_t = \alpha \cdot x_t + (1 - \alpha) \cdot \text{EMA}_{t-1}, \quad \forall t \ge 1$$

**Edge cases:**
- Empty series $X = []$: return `[]`.
- $N < 1$: clamp $N = 1$ ($\alpha = 1.0$, $\text{EMA}_t = x_t$).

---

### 2.2 Z-Score Anomaly Detection (with Interactive Threshold $\sigma$)
Detects point anomalies relative to a rolling baseline window $W$ (default $W = 30$ points).

For each point $x_t$ at index $t$, let the baseline window be $B_t = [x_{\max(0, t-W)}, \dots, x_{t-1}]$ (or $[x_0]$ if $t = 0$):
$$\mu_t = \frac{1}{|B_t|} \sum_{x \in B_t} x$$
$$s_t = \sqrt{\frac{1}{|B_t|} \sum_{x \in B_t} (x - \mu_t)^2}$$

To prevent division by zero on flat/constant signals, apply $\epsilon = 10^{-9}$:
$$z_t = \frac{x_t - \mu_t}{\max(s_t, \epsilon)}$$

Given interactive user threshold $\sigma \in [1.5, 3.5]$ (default $\sigma = 2.5$, step $0.1$):
$$\text{is\_anomaly}_t = \mathbb{I}\!\left(|z_t| > \sigma \;\land\; |B_t| \ge 5\right)$$

**Severity Classification:**
- `normal`: $|z_t| \le \sigma$
- `warning`: $\sigma < |z_t| \le \sigma + 1.0$
- `critical`: $|z_t| > \sigma + 1.0$

*(Requiring $|B_t| \ge 5$ avoids false-positive spikes during cold-start warm-up.)*

---

### 2.3 Tail-Latency Percentiles ($P_{50}, P_{95}, P_{99}$)
Computed over the active query window $X$ (sorted ascending as $x_{(0)} \le x_{(1)} \le \dots \le x_{(n-1)}$) using linear interpolation (`numpy.percentile(X, q, method="linear")`):

For quantile $p \in \{0.50, 0.95, 0.99\}$:
$$k = p \cdot (n - 1), \quad i = \lfloor k \rfloor, \quad f = k - i$$
$$P_{100p} = x_{(i)} + f \cdot \left(x_{(\min(i+1, n-1))} - x_{(i)}\right)$$

**Edge cases:**
- Empty series $X = []$: return `{"p50": 0.0, "p95": 0.0, "p99": 0.0}`.

---

### 2.4 SLA / Uptime Percentage
Measures service availability over $N_{\text{total}}$ probes/points in the selected time range.

A point $p_t$ is **healthy** ($\text{ok}_t = 1$) if:
$$\text{ok}_t = \mathbb{I}\!\left(p_t.\text{is\_up} = \text{true} \;\land\; (p_t.\text{status\_code} \text{ is null} \lor 200 \le p_t.\text{status\_code} < 400)\right)$$

$$\text{SLA} = \begin{cases} \frac{1}{N_{\text{total}}} \sum_{t=0}^{N_{\text{total}}-1} \text{ok}_t \times 100\%, & N_{\text{total}} > 0 \\ 100.0\%, & N_{\text{total}} = 0 \end{cases}$$

---

### 2.5 Weighted System Health Index ($H \in [0, 100]$)
A single composite KPI summarizing overall system health across four normalized sub-scores $S_k \in [0, 100]$:

$$H = \text{clamp}_{[0, 100]}\!\left(w_1 S_{\text{avail}} + w_2 S_{\text{lat}} + w_3 S_{\text{anom}} + w_4 S_{\text{res}}\right)$$

**Default Weights:**
- $w_1 = 0.40$ (**Availability**): $S_{\text{avail}} = \text{SLA}$
- $w_2 = 0.25$ (**Latency**): Given $P_{95}$ and target budget $L_{\text{max}}$ (default $500\text{ ms}$):
  $$S_{\text{lat}} = 100 \cdot \max\!\left(0, \; 1 - \frac{\max(0, P_{95} - L_{\text{target}})}{L_{\text{max}} - L_{\text{target}}}\right), \quad L_{\text{target}} = 100\text{ ms}$$
- $w_3 = 0.20$ (**Anomaly Stability**): Given anomaly ratio $r_{\text{anom}} = \frac{N_{\text{anomalies}}}{N_{\text{total}}}$:
  $$S_{\text{anom}} = 100 \cdot \max(0, \; 1 - 5 \cdot r_{\text{anom}})$$
- $w_4 = 0.15$ (**Resource Saturation**): Given latest CPU/Memory utilization $U \in [0, 100]$ (default $0$ if unavailable):
  $$S_{\text{res}} = 100 - U$$

**Health Status Bands:**
- `healthy`: $H \ge 80.0$
- `degraded`: $50.0 \le H < 80.0$
- `critical`: $H < 50.0$

---

## 3. Worked Numerical Example

Suppose a 10-point latency window has:
- $\text{SLA} = 99.0\%$ ($S_{\text{avail}} = 99.0$)
- $P_{95} = 200\text{ ms}$ ($S_{\text{lat}} = 100 \cdot (1 - \frac{200 - 100}{500 - 100}) = 75.0$)
- $1$ anomaly out of $20$ points ($r_{\text{anom}} = 0.05 \implies S_{\text{anom}} = 100 \cdot (1 - 0.25) = 75.0$)
- Resource utilization $U = 40\%$ ($S_{\text{res}} = 60.0$)

$$H = 0.40(99.0) + 0.25(75.0) + 0.20(75.0) + 0.15(60.0) = 39.6 + 18.75 + 15.0 + 9.0 = 82.35 \quad (\text{healthy})$$

---

## 4. Acceptance Criteria

1. `compute_ema([10, 20, 30], period=3)` ($\alpha = 0.5$) returns `[10.0, 15.0, 22.5]` within `1e-6`.
2. `compute_z_scores` on a constant array `[50.0] * 20` returns `0.0` for all points without `ZeroDivisionError` or `NaN`.
3. Lowering $\sigma$ from `3.0` to `1.5` monotonically increases or preserves `anomaly_count` on any non-constant dataset.
4. `compute_health_index` always returns a float in `[0.0, 100.0]` and correctly classifies `healthy`, `degraded`, and `critical`.


---

## 6. Linear Trend Forecasting & 95% Confidence Band

To project short-term metric trajectories ($k = 1 \dots H_{\text{steps}}$ future intervals ahead of $x_{n-1}$), PulseForge fits an Ordinary Least Squares (OLS) linear trend over the active window $W = \{x_0, x_1, \dots, x_{n-1}\}$:

$$y_i = \beta_0 + \beta_1 i, \quad \beta_1 = \frac{\sum_{i=0}^{n-1}(i - \bar{i})(x_i - \bar{x})}{\sum_{i=0}^{n-1}(i - \bar{i})^2 + \epsilon}, \quad \beta_0 = \bar{x} - \beta_1 \bar{i}$$

where $\epsilon = 10^{-9}$ guards against $n < 2$ or zero variance.

For each future step $j = 1 \dots H_{\text{steps}}$ (at index $t_j = n - 1 + j$), the point forecast and residual standard error $\sigma_{\text{res}}$ are:

$$\hat{x}_{n-1+j} = \beta_0 + \beta_1 (n - 1 + j), \qquad \sigma_{\text{res}} = \sqrt{\frac{1}{\max(1, n - 2)} \sum_{i=0}^{n-1} (x_i - (\beta_0 + \beta_1 i))^2}$$

The 95% prediction confidence band is:

$$\text{Lower}_j = \hat{x}_{n-1+j} - 1.96 \cdot \sigma_{\text{res}} \cdot \sqrt{1 + \frac{j}{n}}, \qquad \text{Upper}_j = \hat{x}_{n-1+j} + 1.96 \cdot \sigma_{\text{res}} \cdot \sqrt{1 + \frac{j}{n}}$$

### Edge-Case Guard
- If $n < 3$ or $H_{\text{steps}} \le 0$, return an empty forecast list `[]`.
