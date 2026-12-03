# РОЗДІЛ 2. ПРОЄКТУВАННЯ ТА МАТЕМАТИЧНЕ МОДЕЛЮВАННЯ СИСТЕМИ

## 2.1. Проєктування структури бази даних та архітектури інформаційної системи

### 2.1.1. Клієнт-серверна архітектура та Docker-контур

Інформаційна система **PulseForge** побудована за модульною клієнт-серверною архітектурою з чітким розділенням рівнів збору телеметрії, математичної обробки, збереження даних та інтерактивної візуалізації. Оркестрація компонентів реалізована через `docker-compose.yml` і складається з трьох ізольованих сервісів (таблиця 2.1).

*Таблиця 2.1 — Сервіси контейнерної архітектури PulseForge*

| Сервіс | Базовий образ / середовище | Порт | Функціональне призначення |
| :--- | :--- | :--- | :--- |
| `db` | `postgres:16-alpine` | `5432` | Основне реляційне та часове сховище даних (`JSONB` + індексована таблиця `metric_points`) |
| `api` | `python:3.13-slim` + FastAPI + Uvicorn | `8000` | Серверна частина: REST API (`/api/v1/*`), WebSocket Hub (`/ws/live/*`), колектори, математичний рушій (`NumPy`), експортер звітів |
| `web` | `node:20-alpine` (збірка) / Vite або Nginx | `5173` (dev) / `80` (prod) | Клієнтський SPA-інтерфейс на базі React, TypeScript, Tailwind CSS, Apache ECharts та `react-grid-layout` |

Для забезпечення запуску без попереднього налаштування (zero-config) у локальному середовищі без Docker або PostgreSQL серверна частина `apps/api/` автоматично використовує вбудовану базу даних SQLite через асинхронний драйвер `aiosqlite` (`sqlite+aiosqlite:///./pulseforge.db`), якщо змінна середовища `DATABASE_URL` не вказує на PostgreSQL.

Узагальнену компонентну архітектуру системи та взаємодію між сервісами наведено на рисунку 2.1.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#EFF6FF', 'primaryBorderColor': '#1D4ED8', 'primaryTextColor': '#0F172A', 'lineColor': '#334155', 'fontSize': '13px'}}}%%
flowchart TB
    subgraph External["Рівень джерел телеметрії"]
        direction LR
        HTTP["HTTP/HTTPS-ендпоінти"]
        LOCAL["Локальний хост (psutil)"]
        SIM["Синтетичні генератори та Push API"]
    end

    subgraph API["Серверний рівень: apps/api (Python 3.13 + FastAPI)"]
        direction LR
        COL["Колектор та HTTP-пробінг (httpx)"]
        MATH["Математичний рушій (NumPy)"]
        REST["REST API (/api/v1/*) + Експортер"]
        WSHUB["WebSocket Hub (/ws/live/*)"]
    end

    subgraph DB["Рівень зберігання: db"]
        PG[("PostgreSQL 16 / SQLite aiosqlite")]
    end

    subgraph WEB["Клієнтський рівень: apps/web (React + TypeScript + Vite)"]
        direction LR
        WSCLIENT["WebSocket-клієнт"]
        GRID["Сітка react-grid-layout"]
        CHARTS["Віджети Apache ECharts"]
        MODAL["AddWidgetModal / WhatIfBar"]
    end

    HTTP -->|"httpx probe"| COL
    LOCAL -->|"psutil"| COL
    SIM -->|"Тіки / /ingest"| COL
    COL -->|"metric_points"| PG
    COL -->|"Вікно даних"| MATH
    MATH -->|"EMA, Z-Score, H"| WSHUB
    MATH -->|"AlertEvent"| PG
    REST <-->|"SQLAlchemy 2.0"| PG
    WSHUB -->|"ws://.../ws/live/{id}"| WSCLIENT
    WSCLIENT --> GRID
    GRID --> CHARTS
    MODAL -->|"REST CRUD"| REST
```

*Рисунок 2.1 — Компонентна архітектура системи PulseForge*

### 2.1.2. Взаємодія за протоколами REST та WebSocket

Обмін даними між клієнтом (`apps/web`) та сервером (`apps/api`) організовано за гібридною моделлю **REST + WebSocket**:

1. **REST API (`/api/v1/*`)** з валідацією через **Pydantic v2** використовується для CRUD-операцій, аналітичних запитів і формування звітів:
   - `/api/v1/dashboards` (`GET`, `POST`, `PATCH`, `DELETE`) — керування дашбордами та темами оформлення;
   - `/api/v1/widgets` (`POST`, `PATCH`, `DELETE`) та `PATCH /api/v1/widgets/batch-layout` — атомарне збереження координат і конфігурацій віджетів;
   - `/api/v1/sources` (`GET`, `POST`, `PATCH`, `DELETE`, `POST /api/v1/sources/{id}/probe`) — реєстрація джерел телеметрії та позачергове опитування HTTP-ендпоінтів;
   - `/api/v1/metrics/query` (`POST`) — вибірка часового ряду з обчисленням EMA, Z-Score, перцентилів і SLA;
   - `/api/v1/metrics/inject-spike` (`POST`) — ін’єкція синтетичного сплеску аномалії для тестування та демонстрації;
   - `/api/v1/alerts/rules` та `/api/v1/alerts/events` (`GET`, `POST`, `PATCH`, `DELETE`, `POST .../acknowledge`) — керування правилами та підтвердження інцидентів;
   - `/api/v1/reports/export` (`GET`) — генерація та завантаження звітів у форматах `pdf`, `csv`, `json`.

2. **WebSocket-потік (`/ws/live/{dashboard_id}`)** забезпечує двонаправлену взаємодію в реальному часі:
   - після підключення сервер перевіряє існування `dashboard_id` (за відсутності закриває з’єднання з кодом `1008`) та негайно надсилає початковий знімок `health_update`;
   - на кожному кроці опитування (`scrape_interval_sec`) сервер транслює події `metric_tick` (нове значення, EMA, Z-Score, прапорець аномалії, перцентилі, SLA %), `alert_triggered` (у разі спрацювання правила або перевищення порогу) та `health_update` (оновлений інтегральний індекс здоров’я $H$);
   - клієнт може надсилати керуючі фрейми `{"action": "set_z_threshold", "z_threshold": ...}` для динамічного перерахунку аномалій у режимі «Що-якщо» (What-If).

Послідовність взаємодії клієнта, WebSocket-хабу, математичного рушія та бази даних під час збору метрик і What-If моделювання наведено на рисунку 2.2.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#EFF6FF', 'primaryBorderColor': '#1D4ED8', 'primaryTextColor': '#0F172A', 'lineColor': '#334155', 'fontSize': '13px'}}}%%
sequenceDiagram
    autonumber
    participant UI as Клієнт (apps/web)
    participant WS as WebSocket Hub
    participant COL as Колектор метрик
    participant MATH as Математичний рушій
    participant DB as БД (PostgreSQL/SQLite)

    UI->>WS: Підключення ws://.../ws/live/{dashboard_id}
    WS->>DB: Перевірка існування дашборду
    WS-->>UI: Початковий кадр health_update (H, status)

    loop Кожен інтервал опитування (tick)
        COL->>DB: Запис нової точки MetricPoint
        COL->>MATH: Передача ковзного вікна W
        MATH-->>COL: EMA, Z-Score, P50/P95/P99, SLA, H
        opt Виявлено аномалію або порушено AlertRule
            COL->>DB: Запис AlertEvent
            COL-->>WS: Подія alert_triggered
        end
        COL-->>WS: Події metric_tick та health_update
        WS-->>UI: Трансляція оновлень на віджети ECharts
    end

    UI->>WS: {"action": "set_z_threshold", "z_threshold": 1.8}
    WS->>MATH: Перерахунок аномалій та H для σ = 1.8
    WS-->>UI: Оновлений кадр health_update
```

*Рисунок 2.2 — Діаграма послідовності збору метрик, обчислень та What-If оновлення*

### 2.1.3. Проєктування структури бази даних

Схема бази даних реалізована за допомогою **SQLAlchemy 2.0 (async)** з використанням переносимих типів (`Uuid`, `JSON().with_variant(JSONB, "postgresql")`, `DateTime(timezone=True)`), що гарантує ідентичну роботу на **PostgreSQL 16** та **SQLite (`aiosqlite`)**.

ER-діаграму бази даних наведено на рисунку 2.3.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#EFF6FF', 'primaryBorderColor': '#1D4ED8', 'primaryTextColor': '#0F172A', 'lineColor': '#334155', 'fontSize': '13px'}}}%%
erDiagram
    DASHBOARDS ||--o{ WIDGETS : contains
    DATA_SOURCES ||--o{ METRIC_POINTS : emits
    DATA_SOURCES ||--o{ ALERT_RULES : monitored_by
    ALERT_RULES ||--o{ ALERT_EVENTS : triggers

    DASHBOARDS {
        uuid id PK
        varchar name
        text description
        varchar theme
        boolean is_default
        timestamptz created_at
        timestamptz updated_at
    }

    WIDGETS {
        uuid id PK
        uuid dashboard_id FK
        varchar title
        varchar widget_type
        jsonb layout
        jsonb config
        timestamptz created_at
        timestamptz updated_at
    }

    DATA_SOURCES {
        uuid id PK
        varchar name
        varchar source_type
        varchar endpoint_url
        integer scrape_interval_sec
        boolean is_active
        jsonb metadata
        timestamptz created_at
    }

    METRIC_POINTS {
        bigint id PK
        uuid source_id FK
        varchar metric_name
        double value
        boolean is_up
        integer status_code
        timestamptz timestamp
    }

    ALERT_RULES {
        uuid id PK
        uuid source_id FK
        varchar name
        varchar metric_name
        varchar condition_type
        double threshold_value
        varchar severity
        boolean is_enabled
        timestamptz created_at
    }

    ALERT_EVENTS {
        uuid id PK
        uuid rule_id FK
        varchar severity
        text message
        double observed_value
        boolean acknowledged
        timestamptz triggered_at
        timestamptz resolved_at
    }
```

*Рисунок 2.3 — ER-діаграма бази даних системи PulseForge*

Нижче наведено детальну специфікацію усіх шести таблиць бази даних:

1. **Таблиця `dashboards`** — зберігає метадані дашбордів та обрану тему оформлення:
   - `id` (`UUID`, `PK`, за замовчуванням `uuid4`) — унікальний ідентифікатор дашборду;
   - `name` (`VARCHAR(120)`, `NOT NULL`) — назва дашборду;
   - `description` (`TEXT`, `NULLABLE`) — опис призначення панелі;
   - `theme` (`VARCHAR(32)`, `NOT NULL`, за замовчуванням `'mission-control-dark'`) — ідентифікатор теми інтерфейсу;
   - `is_default` (`BOOLEAN`, `NOT NULL`, за замовчуванням `false`) — ознака стартового дашборду;
   - `created_at`, `updated_at` (`TIMESTAMPTZ`, `NOT NULL`) — часові мітки створення та оновлення.

2. **Таблиця `widgets`** — зберігає віджети дашборду, їхні координати сітки та конфігурацію математичної обробки:
   - `id` (`UUID`, `PK`) — унікальний ідентифікатор віджета;
   - `dashboard_id` (`UUID`, `FK -> dashboards.id ON DELETE CASCADE`, `NOT NULL`) — зв’язок із батьківським дашбордом;
   - `title` (`VARCHAR(120)`, `NOT NULL`) — заголовок віджета;
   - `widget_type` (`VARCHAR(32)`, `NOT NULL`) — тип візуалізації (`timeseries`, `kpi_gauge`, `bar_distribution`, `topology_graph`, `alert_feed`, `sla_summary`);
   - `layout` (`JSONB`, `NOT NULL`) — координати та обмеження `react-grid-layout` (`x`, `y`, `w`, `h`, `minW`, `minH`);
   - `config` (`JSONB`, `NOT NULL`) — конфігурація візуального пайплайну (`source_id`, `metric_name`, `time_range`, `math_transform`, `unit`, `thresholds`);
   - `created_at`, `updated_at` (`TIMESTAMPTZ`, `NOT NULL`) — часові мітки.

3. **Таблиця `data_sources`** — зберігає налаштування джерел телеметрії (симулятори або реальні HTTP/HTTPS-сервіси):
   - `id` (`UUID`, `PK`) — ідентифікатор джерела;
   - `name` (`VARCHAR(120)`, `NOT NULL`, `UNIQUE`) — унікальна назва джерела;
   - `source_type` (`VARCHAR(32)`, `NOT NULL`) — тип джерела (`http_probe`, `local_host`, `simulated_host`, `simulated_service`);
   - `endpoint_url` (`VARCHAR(512)`, `NULLABLE`) — URL для HTTP-перевірки (обов’язковий для `http_probe`);
   - `scrape_interval_sec` (`INTEGER`, `NOT NULL`, за замовчуванням `5`, перевірка `>= 1`) — інтервал опитування в секундах;
   - `is_active` (`BOOLEAN`, `NOT NULL`, за замовчуванням `true`) — прапорець активності збору;
   - `metadata` (`JSONB`, `NOT NULL`, за замовчуванням `{}`) — додаткові теги (регіон, рівень критичності тощо);
   - `created_at` (`TIMESTAMPTZ`, `NOT NULL`) — час реєстрації джерела.

4. **Таблиця `metric_points`** — високопродуктивна таблиця часових рядів телеметрії:
   - `id` (`BIGINT` / `INTEGER` для SQLite, `PK`, `AUTOINCREMENT`) — послідовний первинний ключ для швидкої вставки;
   - `source_id` (`UUID`, `FK -> data_sources.id ON DELETE CASCADE`, `NOT NULL`) — посилання на джерело;
   - `metric_name` (`VARCHAR(64)`, `NOT NULL`) — назва метрики (`cpu_percent`, `memory_percent`, `http_latency_ms`, `rps`, `error_rate`);
   - `value` (`DOUBLE PRECISION`, `NOT NULL`) — числове значення вимірювання;
   - `is_up` (`BOOLEAN`, `NOT NULL`, за замовчуванням `true`) — статус доступності сервісу;
   - `status_code` (`INTEGER`, `NULLABLE`) — HTTP-код відповіді для джерел типу `http_probe`;
   - `timestamp` (`TIMESTAMPTZ`, `NOT NULL`) — час фіксації точки.

5. **Таблиця `alert_rules`** — визначає правила автоматичного виявлення інцидентів:
   - `id` (`UUID`, `PK`) — ідентифікатор правила;
   - `source_id` (`UUID`, `FK -> data_sources.id ON DELETE CASCADE`, `NOT NULL`) — прив’язка до джерела даних;
   - `name` (`VARCHAR(120)`, `NOT NULL`) — назва правила;
   - `metric_name` (`VARCHAR(64)`, `NOT NULL`) — контрольована метрика;
   - `condition_type` (`VARCHAR(32)`, `NOT NULL`) — тип умови (`gt`, `lt`, `z_score_gt`, `downtime`);
   - `threshold_value` (`DOUBLE PRECISION`, `NOT NULL`) — порогове значення;
   - `severity` (`VARCHAR(16)`, `NOT NULL`) — рівень критичності (`info`, `warning`, `critical`);
   - `is_enabled` (`BOOLEAN`, `NOT NULL`, за замовчуванням `true`) — стан активності правила;
   - `created_at` (`TIMESTAMPTZ`, `NOT NULL`) — час створення.

6. **Таблиця `alert_events`** — незмінний журнал зафіксованих сповіщень зі станом підтвердження оператором:
   - `id` (`UUID`, `PK`) — ідентифікатор події;
   - `rule_id` (`UUID`, `FK -> alert_rules.id ON DELETE CASCADE`, `NOT NULL`) — правило, що викликало сповіщення;
   - `severity` (`VARCHAR(16)`, `NOT NULL`) — рівень критичності події;
   - `message` (`TEXT`, `NOT NULL`) — деталізований текст повідомлення;
   - `observed_value` (`DOUBLE PRECISION`, `NOT NULL`) — зафіксоване значення метрики;
   - `acknowledged` (`BOOLEAN`, `NOT NULL`, за замовчуванням `false`) — ознака підтвердження оператором;
   - `triggered_at` (`TIMESTAMPTZ`, `NOT NULL`) — час спрацювання;
   - `resolved_at` (`TIMESTAMPTZ`, `NULLABLE`) — час усунення інциденту.

Зв’язки між таблицями забезпечують каскадне видалення (`ON DELETE CASCADE`): видалення дашборду автоматично очищує його віджети, а видалення джерела даних — усі пов’язані точки метрик, правила та події сповіщень. Для прискорення вибірок створено чотири індекси (таблиця 2.2).

*Таблиця 2.2 — Індекси бази даних для оптимізації запитів*

| Назва індексу | Таблиця | Стовпці | Призначення |
| :--- | :--- | :--- | :--- |
| `ix_widgets_dashboard_id` | `widgets` | `(dashboard_id)` | Швидке завантаження всіх віджетів обраного дашборду |
| `ix_metric_points_query` | `metric_points` | `(source_id, metric_name, timestamp DESC)` | Вибірка ковзного вікна та часових інтервалів за $< 10\text{ мс}$ |
| `ix_metric_points_ts` | `metric_points` | `(timestamp DESC)` | Очищення застарілих даних і побудова глобальної хронології |
| `ix_alert_events_triggered` | `alert_events` | `(triggered_at DESC, acknowledged)` | Сортування стрічки сповіщень і підрахунок непідтверджених подій |

---

## 2.2. Розробка алгоритмів обробки даних та математичної моделі

Математичний рушій системи (`apps/api/app/services/math_engine.py`) реалізовано на базі векторизованих операцій бібліотеки **NumPy**. Вхідними даними для аналізу виступає впорядкований часовий ряд телеметрії $X = [x_0, x_1, \dots, x_{n-1}]$.

### 2.2.1. Експоненційне ковзне середнє (EMA)

Для згладжування високочастотного шуму при збереженні чутливості до останніх змін використовується експоненційне ковзне середнє (Exponential Moving Average, EMA). Коефіцієнт згладжування $\alpha$ обчислюється для періоду вікна $N \in \mathbb{Z}_{\ge 1}$ (за замовчуванням $N = 10$):

$$\alpha = \frac{2}{N + 1}$$

Рекурентне співвідношення для обчислення EMA має вигляд:

$$\text{EMA}_0 = x_0$$
$$\text{EMA}_t = \alpha \cdot x_t + (1 - \alpha) \cdot \text{EMA}_{t-1}, \quad \forall t \in \{1, \dots, n - 1\}$$

де:
- $x_t$ — виміряне значення метрики в дискретний момент часу $t$;
- $N$ — період згладжування (при $N < 1$ значення обмежується знизу до $N = 1$, що дає $\alpha = 1.0$ і $\text{EMA}_t = x_t$);
- $\alpha \in (0, 1]$ — ваговий коефіцієнт впливу поточного спостереження;
- $\text{EMA}_t$ — згладжене значення тренду на кроці $t$ (для порожнього ряду $X = []$ повертається порожній масив).

### 2.2.2. Виявлення статистичних аномалій методом Z-Score

Для виявлення точкових аномалій відносно локальної історії використовується стандартизована оцінка (Z-Score) на основі ковзного базового вікна шириною $W$ (за замовчуванням $W = 30$ точок). Для кожної точки $x_t$ формується базове вікно $B_t = [x_{\max(0, t-W)}, \dots, x_{t-1}]$ (або $[x_0]$ при $t = 0$), за яким обчислюються вибіркове середнє $\mu_t$ та стандартне відхилення $s_t$:

$$\mu_t = \frac{1}{|B_t|} \sum_{x \in B_t} x$$
$$s_t = \sqrt{\frac{1}{|B_t|} \sum_{x \in B_t} (x - \mu_t)^2}$$

Щоб уникнути ділення на нуль на стаціонарних (константних) ділянках сигналу, застосовується мала константа $\epsilon = 10^{-9}$:

$$z_t = \frac{x_t - \mu_t}{\max(s_t, \epsilon)}$$

Точка класифікується як аномалія при перевищенні інтерактивного порогу $\sigma \in [1.5, 3.5]$ (крок $0.1$, за замовчуванням $\sigma = 2.5$) за умови достатнього прогріву вікна ($|B_t| \ge 5$):

$$\text{is\_anomaly}_t = \mathbb{I}\!\left(|z_t| > \sigma \;\land\; |B_t| \ge 5\right)$$

де:
- $B_t$ — базове ковзне вікно попередніх спостережень довжиною $|B_t|$;
- $\mu_t, s_t$ — локальне математичне сподівання та середньоквадратичне відхилення у вікні $B_t$;
- $\epsilon = 10^{-9}$ — захисний поріг від ділення на нуль;
- $z_t$ — стандартизоване відхилення точки $x_t$ у одиницях стандартного відхилення;
- $\sigma \in [1.5, 3.5]$ — поріг чутливості, що керується оператором через панель What-If;
- $\mathbb{I}(\cdot)$ — індикаторна функція ($1$, якщо умова істинна, інакше $0$).

Класифікація рівня критичності відхилення здійснюється за правилом:
- `normal`: $|z_t| \le \sigma$;
- `warning`: $\sigma < |z_t| \le \sigma + 1.0$;
- `critical`: $|z_t| > \sigma + 1.0$.

### 2.2.3. Хвостові перцентилі ($P_{50}, P_{95}, P_{99}$)

Оцінка розподілу часу відгуку виконується на відсортованій за зростанням вибірці $x_{(0)} \le x_{(1)} \le \dots \le x_{(n-1)}$ методом лінійної інтерполяції (`numpy.percentile(..., method="linear")`). Для квантиля $p \in \{0.50, 0.95, 0.99\}$:

$$k = p \cdot (n - 1), \quad i = \lfloor k \rfloor, \quad f = k - i$$
$$P_{100p} = x_{(i)} + f \cdot \left(x_{(\min(i+1, n-1))} - x_{(i)}\right)$$

де:
- $n$ — кількість точок у вибірці (при $n = 0$ усі перцентилі приймаються рівними $0.0$);
- $p$ — рівень квантиля ($0.50$ для медіани $P_{50}$, $0.95$ для $P_{95}$, $0.99$ для $P_{99}$);
- $i$ — ціла частина індексу позиції $k$, а $f$ — дробова частина для інтерполяції між сусідніми елементами.

### 2.2.4. Показник доступності SLA

Частка успішної роботи сервісу (SLA %) за $N_{\text{total}}$ перевірок визначається індикатором справності кожної точки $p_t$:

$$\text{ok}_t = \mathbb{I}\!\left(p_t.\text{is\_up} = \text{true} \;\land\; \left(p_t.\text{status\_code} \text{ is null} \lor 200 \le p_t.\text{status\_code} < 400\right)\right)$$

$$\text{SLA} = \begin{cases} \dfrac{1}{N_{\text{total}}} \displaystyle\sum_{t=0}^{N_{\text{total}}-1} \text{ok}_t \times 100\%, & N_{\text{total}} > 0 \\[8pt] 100.0\%, & N_{\text{total}} = 0 \end{cases}$$

де:
- $p_t.\text{is\_up}$ — булева ознака успішного з’єднання з джерелом;
- $p_t.\text{status\_code}$ — HTTP-код відповіді (для синтетичних джерел дорівнює `null`, для HTTP-проб вважається успішним діапазон $[200, 399]$);
- $N_{\text{total}}$ — загальна кількість вимірювань у вибраному часовому вікні.

### 2.2.5. Інтегральний індекс здоров’я системи ($H \in [0, 100]$)

Для комплексної оцінки стану інфраструктури обчислюється зважений інтегральний індекс здоров’я $H \in [0, 100]$ на основі чотирьох нормалізованих субіндексів $S_k \in [0, 100]$:

$$H = \text{clamp}_{[0, 100]}\!\left(w_1 S_{\text{avail}} + w_2 S_{\text{lat}} + w_3 S_{\text{anom}} + w_4 S_{\text{res}}\right)$$

де вагові коефіцієнти та складові визначаються так:
- $w_1 = 0.40$ (**Доступність**): $S_{\text{avail}} = \text{SLA}$;
- $w_2 = 0.25$ (**Затримка відгуку**):
  $$S_{\text{lat}} = 100 \cdot \max\!\left(0, \; 1 - \frac{\max(0, P_{95} - L_{\text{target}})}{L_{\text{max}} - L_{\text{target}}}\right)$$
  де $L_{\text{target}} = 100\text{ мс}$ — цільова затримка, $L_{\text{max}} = 500\text{ мс}$ — граничний бюджет затримки;
- $w_3 = 0.20$ (**Стабільність / відсутність аномалій**):
  $$S_{\text{anom}} = 100 \cdot \max\!\left(0, \; 1 - 5 \cdot r_{\text{anom}}\right), \quad r_{\text{anom}} = \frac{N_{\text{anomalies}}}{N_{\text{total}}}$$
  де $r_{\text{anom}}$ — частка аномальних точок у вікні аналізу;
- $w_4 = 0.15$ (**Насичення ресурсів**):
  $$S_{\text{res}} = 100 - U$$
  де $U \in [0, 100]$ — поточне завантаження CPU/пам’яті у відсотках (за відсутності метрик ресурсів приймається $U = 0$).

За значенням $H$ система класифікує загальний стан у три діапазони:
- `healthy` (справний): $H \ge 80.0$;
- `degraded` (деградований): $50.0 \le H < 80.0$;
- `critical` (критичний): $H < 50.0$.

На рисунку 2.4 наведено ілюстрацію декомпозиції індексу здоров’я $H$ на контрольному числовому прикладі ($\text{SLA}=99.0\%$, $P_{95}=200\text{ мс}$, 5 аномалій зі 100 точок, $U=40\%$, що дає $H = 82.35$).

![Декомпозиція інтегрального індексу здоров’я H (контрольний приклад)](diagrams/ch2_fig5_health_index.png)

### 2.2.6. Короткострокове прогнозування тренду (OLS Forecasting) та 95% довірчий інтервал

Для проєктування короткострокової траєкторії метрик на $k = 1 \dots H_{\text{steps}}$ кроків уперед (за замовчуванням $H_{\text{steps}} = 6$) система будує лінійну регресію методом найменших квадратів (OLS) над активним вікном $W = [x_0, x_1, \dots, x_{n-1}]$:

$$\beta_1 = \frac{\sum_{i=0}^{n-1}(i - \bar{i})(x_i - \bar{x})}{\sum_{i=0}^{n-1}(i - \bar{i})^2 + \epsilon}, \qquad \beta_0 = \bar{x} - \beta_1 \bar{i}$$

Точковий прогноз $\hat{x}_{n-1+j}$ на крок $j \in \{1, \dots, H_{\text{steps}}\}$, стандартна похибка залишків $\sigma_{\text{res}}$ та межі 95% довірчого інтервалу визначаються як:

$$\hat{x}_{n-1+j} = \beta_0 + \beta_1 (n - 1 + j), \qquad \sigma_{\text{res}} = \sqrt{\frac{1}{\max(1, n - 2)} \sum_{i=0}^{n-1} (x_i - (\beta_0 + \beta_1 i))^2}$$

$$\text{Lower}_j = \hat{x}_{n-1+j} - 1.96 \cdot \sigma_{\text{res}} \cdot \sqrt{1 + \frac{j}{n}}, \qquad \text{Upper}_j = \hat{x}_{n-1+j} + 1.96 \cdot \sigma_{\text{res}} \cdot \sqrt{1 + \frac{j}{n}}$$

де:
- $\beta_0, \beta_1$ — вільний член та нахил лінійного тренду;
- $\sigma_{\text{res}}$ — оцінка стандартного відхилення залишків моделі;
- $1.96$ — квантиль стандартного нормального розподілу для рівня довіри 95% (при $n < 3$ прогноз не будується).

Комплексний результат роботи математичного рушія (`compute_ema`, `compute_z_scores` для порогів $\sigma = 2.5$ і $\sigma = 1.8$, а також `compute_forecast`) на часовому ряді затримки зі сплеском показано на рисунку 2.5.

![Математична обробка часового ряду: EMA, Z-score та OLS-прогнозування](diagrams/ch2_fig4_math_ema_zscore.png)

### 2.2.7. Алгоритм обробки метрик у реальному часі

На рисунку 2.6 подано блок-схему алгоритму потокової обробки телеметрії, що виконується фоновим колектором та математичним рушієм на кожному циклі опитування.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#EFF6FF', 'primaryBorderColor': '#1D4ED8', 'primaryTextColor': '#0F172A', 'lineColor': '#334155', 'fontSize': '14px'}}}%%
flowchart TB
    subgraph S1["1. Збір даних"]
        direction LR
        START(["Старт циклу<br/>(scrape_interval_sec)"]) --> FETCH["Отримання точки x_t<br/>(HTTP / psutil / Gen)"]
        FETCH --> SAVE_PT["Запис MetricPoint у БД"]
    end

    subgraph S2["2. Математичний рушій NumPy"]
        direction LR
        LOAD_WIN["Вибірка вікна X<br/>(останні W точок)"] --> CALC_EMA["Обчислення EMA_t<br/>та Z-Score z_t"]
        CALC_EMA --> CALC_PCT["Розрахунок P50/P95/P99,<br/>SLA %, H та OLS"]
    end

    subgraph S3["3. Алертинг і трансляція"]
        direction LR
        CHECK_ANOM{"|z_t| > σ і |B_t| ≥ 5<br/>або AlertRule?"}
        CHECK_ANOM -->|"Так"| CREATE_ALERT["Запис AlertEvent<br/>та alert_triggered"]
        CHECK_ANOM -->|"Ні"| BROADCAST["Розсилка metric_tick<br/>та health_update (WS)"]
        CREATE_ALERT --> BROADCAST
        BROADCAST --> END(["Очікування наступного тіку"])
    end

    S1 --> S2
    S2 --> S3
```

*Рисунок 2.6 — Блок-схема алгоритму потокової обробки метрик у реальному часі*

---

## 2.3. Проєктування веб-інтерфейсу та звітних форм

### 2.3.1. Структурна схема веб-інтерфейсу

Клієнтський веб-застосунок (`apps/web/`) спроєктовано у стилі «Mission-Control» (темна тема за замовчуванням із підтримкою перемикання пресетів `mission-control-dark`, `cyber-amber`, `arctic-light` та повноекранного режиму презентації **Kiosk Mode**). Структурну схему взаємодії основних компонентів інтерфейсу наведено на рисунку 2.7.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#EFF6FF', 'primaryBorderColor': '#1D4ED8', 'primaryTextColor': '#0F172A', 'lineColor': '#334155', 'fontSize': '13px'}}}%%
flowchart TD
    APP["App.tsx (Кореневий контейнер інтерфейсу)"]
    APP --> TOP["TopBar.tsx<br/>(Дашборди, H, LIVE, Spike, Export, Kiosk)"]
    APP --> WHATIF["WhatIfBar.tsx<br/>(Повзунок Z-Score σ, діапазон 5m..6h)"]
    APP --> GRID["DashboardGrid.tsx<br/>(12-кол. сітка react-grid-layout)"]
    APP --> MODALS["Модальні вікна та панелі<br/>(AddWidget, Sources, Rules, Ctrl+K)"]

    GRID --> W1["TimeseriesWidget<br/>(Лінійний + EMA + OLS)"]
    GRID --> W2["KpiGaugeWidget<br/>(Радіальний індекс H)"]
    GRID --> W3["BarDistributionWidget<br/>(Перцентилі P50/P95/P99)"]
    GRID --> W4["TopologyGraphWidget<br/>(Граф залежностей)"]
    GRID --> W5["AlertFeedWidget<br/>(Стрічка + Acknowledge)"]
    GRID --> W6["SlaSummaryWidget<br/>(Таблиця SLA та бюджету)"]
```

*Рисунок 2.7 — Структурна схема компонентів веб-інтерфейсу PulseForge*

Ключові функціональні модулі інтерфейсу:
- **`TopBar.tsx`** — верхня панель навігації висотою `h-14`, що містить перемикач дашбордів (та кнопку створення нового дашборду), індикатор стану WebSocket-з’єднання (`LIVE`), кольоровий бейдж поточного індексу здоров’я $H$, кнопки **+ Add Widget**, **Inject Spike** (демонстраційний сплеск), меню **Export Audit** (`PDF`, `CSV`, `JSON`), перемикач тем оформлення та кнопку **Kiosk Mode** (блокує перетягування/зміну розміру віджетів і приховує елементи редагування).
- **`WhatIfBar.tsx`** — інтерактивна панель моделювання «Що-якщо» з повзунком порогу Z-Score $\sigma \in [1.5, 3.5]$ (крок `0.1`, за замовчуванням `2.5`) та швидким вибором часового діапазону (`5m`, `15m`, `1h`, `6h`). Зміна $\sigma$ миттєво оновлює стан на клієнті та надсилає команду `set_z_threshold` через WebSocket.
- **`DashboardGrid.tsx`** — адаптивна 12-колонкова сітка на базі `react-grid-layout` (`rowHeight={70}`, `margin={[12, 12]}`). Перетягування та зміна розміру карток віджетів фіксуються з затримкою (debounce `400 мс`) через `PATCH /api/v1/widgets/batch-layout`. Підтримуються 6 типів віджетів: `TimeseriesWidget`, `KpiGaugeWidget`, `BarDistributionWidget`, `TopologyGraphWidget` (на базі Apache ECharts), а також операційні React-компоненти `AlertFeedWidget` і `SlaSummaryWidget`.
- **`AddWidgetModal.tsx`** — 3-етапний безкодовий майстер візуального пайплайну: (1) вибір джерела даних, (2) вибір метрики та типу віджета, (3) налаштування математичної трансформації (період EMA, поріг $\sigma$) із живим попереднім переглядом графіка ECharts через `POST /api/v1/metrics/query`.
- **`SourcesDrawer.tsx`** — висувна бічна панель для перегляду статусу активних джерел телеметрії, додавання нових HTTP/HTTPS-ендпоінтів, локального моніторингу ОС (`local_host` через `psutil`) або симуляторів, копіювання `curl`-команди для зовнішнього Push API (`POST /api/v1/ingest`), запуску примусової перевірки (`probe`) та видалення джерел.
- **`CommandPalette.tsx`**, **`AlertRulesModal.tsx`** та **`WidgetInspectorModal.tsx`** — панель швидкого керування з клавіатури (`Ctrl+K`), консоль створення/видалення правил алертів і підтвердження інцидентів, а також повноекранний інспектор віджета з обчисленням `Min/Max/Mean/P95/Anomalies`.
- **Моніторинг самої платформи (`GET /metrics` і middleware)** — кожна HTTP-відповідь містить заголовки трасування `X-Request-ID` та `X-Process-Time-Ms`, а ендпоінт `/metrics` експортує стан платформи у форматі Prometheus / OpenMetrics.

### 2.3.2. Проєктування звітних форм

Підсистема формування звітності (`apps/api/app/services/report_service.py`) агрегує дані через функцію `gather_report_data` за обраним дашбордом і часовим вікном (`5m`, `15m`, `1h`, `6h`, `24h`). До складу звіту входять метадані дашборду, інтегральний індекс здоров’я $H$ та його статус, зведена статистика за кожним джерелом (кількість точок, SLA %, $P_{50}$, $P_{95}$, $P_{99}$, кількість аномалій) і до 25 останніх подій зі стрічки `alert_events`.

Підтримуються три формати експорту через ендпоінт `GET /api/v1/reports/export`:
1. **PDF-звіт (`render_pdf_report`, `application/pdf`)** — формується програмно бібліотекою **ReportLab** (`SimpleDocTemplate` формату A4, компоненти `Paragraph`, `Spacer`, `Table`, `TableStyle`). Містить заголовок з назвою дашборду, часову мітку генерації, виділений блок `System Health Index` із текстовим статусом (`HEALTHY` / `DEGRADED` / `CRITICAL`) та стилізовану таблицю показників усіх джерел даних.
2. **CSV-таблиця (`render_csv_report`, `text/csv`)** — структурований табличний експорт у кодуванні UTF-8 для подальшого аналізу в Excel або BI-інструментах, що включає шапку з індексом здоров’я та рядки агрегованих метрик по кожному джерелу.
3. **JSON-документ (`render_json_report`, `application/json`)** — повний машиночитний зріз (включно з деталізованим масивом `recent_alerts`) для автоматизованого аудиту та інтеграції із зовнішніми системами.
