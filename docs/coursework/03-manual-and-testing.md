# РОЗДІЛ 3. ІНСТРУКЦІЯ КОРИСТУВАЧА ТА ТЕСТУВАННЯ СИСТЕМИ

## 3.1. Мінімальні технічні параметри

Інформаційна система **PulseForge** («Конструктор дашбордів моніторингу») розроблена як модульний веб-застосунок із клієнт-серверною архітектурою, що може функціонувати як у контейнеризованому середовищі Docker Compose, так і в локальному режимі без зовнішньої СКБД завдяки вбудованому механізму fallback на SQLite.

Мінімальні та рекомендовані апаратно-програмні вимоги до серверної та клієнтської частин наведено в таблиці 3.1.

*Таблиця 3.1 — Мінімальні технічні параметри для розгортання та експлуатації PulseForge*

| Компонент | Мінімальні вимоги | Рекомендовані вимоги |
| :--- | :--- | :--- |
| **Серверна частина (апаратні ресурси)** | 2-ядерний x86_64/ARM64 CPU, 2 ГБ RAM, 2 ГБ вільного дискового простору | 4-ядерний CPU, 4+ ГБ RAM, 5+ ГБ вільного дискового простору (SSD) |
| **Клієнтська частина (робоче місце оператора)** | 2-ядерний CPU, 4 ГБ RAM, дисплей 1280×720 | 4-ядерний CPU, 8+ ГБ RAM, дисплей Full HD (1920×1080) або вище |
| **Операційна система** | Windows 10/11 (64-bit), Linux (Ubuntu 22.04+ / Debian 12+), macOS 13+ | Windows 11 з WSL 2 або Linux x86_64 |
| **Контейнеризація (рекомендований спосіб)** | Docker Desktop 4.25+ / Docker Engine 24+ із Docker Compose v2 | Docker Desktop / Docker Engine актуальної стабільної версії |
| **СКБД** | PostgreSQL 16 (`postgres:16-alpine`) або SQLite 3 (через `aiosqlite` fallback) | PostgreSQL 16 (`postgres:16-alpine`) з persistent volume `pgdata` |
| **Середовище виконання Backend (локально)** | Python 3.11+ (у Docker використовується `python:3.13-slim`) | Python 3.13, `pip`, `venv` |
| **Середовище виконання Frontend (локально)** | Node.js 20 LTS (`node:20-alpine`), `npm` 10+ | Node.js 20 LTS, `npm` 10+ |
| **Веб-браузер клієнта** | Google Chrome 120+, Mozilla Firefox 120+, Microsoft Edge 120+ (підтримка WebSocket, Canvas/SVG) | Актуальна версія Google Chrome / Microsoft Edge / Firefox |

---

## 3.2. Порядок встановлення та налаштування системи

### 3.2.1. Контейнеризований запуск через Docker Compose (основний режим)

Конфігурація розгортання описана у файлі `docker-compose.yml` у корені проєкту та об'єднує три сервіси:
1. `db` (`pulseforge-db`) — образ `postgres:16-alpine` на порту `5432` із перевіркою готовності (`healthcheck` через `pg_isready`).
2. `api` (`pulseforge-api`) — образ на базі `python:3.13-slim` (`apps/api/Dockerfile`) на порту `8000`, що очікує переходу `db` у стан `service_healthy` та запускає ASGI-сервер `uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload`.
3. `web` (`pulseforge-web`) — образ на базі `node:20-alpine` (`apps/web/Dockerfile`) на порту `5173`, що запускає Vite dev-сервер `npm run dev -- --host 0.0.0.0 --port 5173`.

**Послідовність дій для розгортання:**
1. Переконатися, що Docker Desktop (або Docker Engine + Compose plugin) запущений, а порти `5432`, `8000` та `5173` вільні.
2. Перейти до кореневої директорії проєкту та виконати збірку і фоновий запуск контейнерів:
   ```bash
   docker compose up -d --build
   ```
3. Перевірити статус контейнерів та переконатися, що всі сервіси перебувають у стані `Up` / `healthy`:
   ```bash
   docker compose ps
   ```
4. Перевірити працездатність серверного API:
   - `GET http://localhost:8000/health` — повертає JSON зі статусом `"status": "ok"`.
   - `GET http://localhost:8000/api/v1/dashboards` — повертає список дашбордів (після першого старту автоматично створюється демонстраційний дашборд `Mission Control` із 6 віджетами та 3 джерелами даних).
5. Відкрити клієнтський інтерфейс у браузері за адресою `http://localhost:5173`.

Для зупинки системи використовується команда `docker compose down` (або `docker compose down -v` для повного очищення тому `pgdata`).

### 3.2.2. Альтернативний локальний запуск без Docker (SQLite fallback)

Для середовищ без встановленого Docker або зовнішнього сервера PostgreSQL у конфігурації `apps/api/app/config.py` (клас `Settings`) реалізовано автоматичний fallback на локальну файлову БД SQLite через асинхронний драйвер `aiosqlite`: якщо змінна середовища `DATABASE_URL` не задана або порожня, використовується значення за замовчуванням `sqlite+aiosqlite:///./pulseforge.db`.

**Послідовність локального запуску:**

1. **Запуск Backend (`apps/api`):**
   ```bash
   cd apps/api
   python -m venv .venv
   # Windows PowerShell: .\.venv\Scripts\Activate.ps1
   # Linux/macOS: source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
2. **Запуск Frontend (`apps/web`):**
   ```bash
   cd apps/web
   npm install
   npm run dev -- --host 0.0.0.0 --port 5173
   ```
3. **Налаштування змінних середовища (за потреби):**
   - Для API (`apps/api/.env`): `DATABASE_URL`, `CORS_ORIGINS` (за замовчуванням `http://localhost:5173,http://127.0.0.1:5173`), `COLLECTOR_TICK_SEC` (`1.0`), `ENABLE_COLLECTOR` (`true`), `DEFAULT_Z_THRESHOLD` (`2.5`).
   - Для Web (`apps/web/.env`): `VITE_API_BASE_URL` (`http://localhost:8000`), `VITE_WS_BASE_URL` (`ws://localhost:8000`).

---

## 3.3. Структура інтерфейсу та порядок роботи із системою

Графічний інтерфейс користувача PulseForge побудований за принципом операційного центру («Mission Control») та складається з таких основних зон:
- **Верхня панель керування (`TopBar`, `apps/web/src/components/TopBar.tsx`)**: логотип системи, селектор активного дашборду, кнопка створення нового дашборду або шаблону (`New`), кнопка палітри команд (`⌘K` / `Ctrl+K`), індикатор індексу здоров'я (`H = ...` зі статусом `healthy` / `degraded` / `critical`), індикатор стану WebSocket-з'єднання (`LIVE` / `SYNC` / `OFFLINE`) з кнопкою паузи/відновлення стріму, кнопка консолі правил алертів (`Rules`), кнопка керування джерелами (`Sources`), кнопка додавання віджета (`Add Widget`), кнопка генерації тестового сплеску (`Inject Spike`), імпорт/експорт JSON-конфігу дашборду, меню аудит-звітів (`Export Audit`: `PDF`, `CSV`, `JSON`), перемикач колірних тем та кнопка повноекранного режиму (`Kiosk`).
- **Панель моделювання порогів (`WhatIfBar`, `apps/web/src/components/WhatIfBar.tsx`)**: повзунок `What-If Z-Score` (`1.5σ`–`3.5σ`, крок `0.1`), лічильник активних аномалій (`Active Anomalies`), розбивка складових індексу здоров'я (`Avail`, `Lat`, `Anom`, `Sat`) та перемикач часового вікна (`5m`, `15m`, `1h`, `6h`).
- **Інтерактивна сітка віджетів (`DashboardGrid`, `apps/web/src/components/DashboardGrid.tsx`)**: 12-колонкова drag-and-drop сітка на базі `react-grid-layout`, що підтримує 6 типів віджетів (`timeseries`, `kpi_gauge`, `bar_distribution`, `topology_graph`, `alert_feed`, `sla_summary`).

Узагальнений сценарій контрольного прикладу роботи оператора наведено на рисунку 3.1, а макет робочої зони інтерфейсу «Mission Control» — на рисунку 3.2.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#EFF6FF', 'primaryBorderColor': '#1D4ED8', 'primaryTextColor': '#0F172A', 'lineColor': '#334155', 'fontSize': '14px'}}}%%
flowchart TB
    subgraph R1["Етапи 1–4: Моніторинг та What-If аналіз"]
        direction LR
        S1["1. Відкриття дашборду<br/>«Mission Control» (:5173)"] --> S2["2. Корекція порога σ<br/>у WhatIfBar (WS)"]
        S2 --> S3["3. Натискання<br/>«Inject Spike» у TopBar"]
        S3 --> S4["4. Перевірка аномалій<br/>та Acknowledge в Alert Feed"]
    end

    subgraph R2["Етапи 5–8: Конструювання та звітність"]
        direction LR
        S5["5. Додавання віджета<br/>через AddWidgetModal"] --> S6["6. Реєстрація джерела<br/>в SourcesDrawer"]
        S6 --> S7["7. Експорт аудит-звіту<br/>(PDF / CSV / JSON)"]
        S7 --> S8["8. Перемикання в<br/>Kiosk-режим (клавіша F)"]
    end

    R1 --> R2
```

*Рисунок 3.1 — Послідовність кроків контрольного прикладу роботи з системою PulseForge*

![Схема компонування інтерфейсу «Mission Control» (12-колонкова сітка)](diagrams/ch3_fig2_ui_layout.png)

### Покроковий контрольний приклад

1. **Відкриття дашборду «Mission Control»**:
   Після переходу на `http://localhost:5173` система завантажує активний дашборд `Mission Control` із 6 попередньо налаштованими віджетами (`Time Series + EMA`, `KPI Radial Gauge`, `P50/P95/P99 Bars`, `Service Topology`, `Alert Feed`, `SLA Summary`). У `TopBar` відображається поточний індекс здоров’я `H` та зелений індикатор `LIVE`, що підтверджує активне WebSocket-з’єднання `/ws/live/{dashboard_id}`.

2. **Зміна порога чутливості $\sigma$ через `WhatIfBar`**:
   Оператор переміщує повзунок `What-If Z-Score` у `WhatIfBar` (наприклад, із базового значення `2.5σ` до `1.8σ`). Клієнт надсилає через WebSocket повідомлення `{"action": "set_z_threshold", "z_threshold": 1.8}`, сервер перераховує аномалії та повертає подію `health_update`. На інтерфейсі оновлюється індикатор `σ = 1.8`, лічильник `Active Anomalies` та маркери викидів на графіках часових рядів без перезавантаження сторінки.

3. **Генерація синтетичної аномалії кнопкою `Inject Spike`**:
   Оператор натискає кнопку `Inject Spike` у `TopBar`. Фронтенд виконує запит `POST /api/v1/metrics/inject-spike`, який додає серію точок із підвищеною величиною (за замовчуванням множник `4.0x`). Це викликає спрацювання Z-score детектора, зниження індексу здоров’я `H` та появу червоних маркерів аномалій на графіку часових рядів.

4. **Перевірка аномалій та підтвердження інциденту (`Acknowledge`)**:
   У віджеті `Alert Feed` миттєво з’являється новий запис про перевищення порогу. Оператор аналізує деталі сповіщення та підтверджує інцидент в один клік кнопкою `Acknowledge` (`POST /api/v1/alerts/events/{id}/acknowledge`), переводячи подію у статус опрацьованої.

5. **Створення нового віджета через 3-кроковий `AddWidgetModal`**:
   Оператор натискає кнопку `Add Widget` у `TopBar`, відкриваючи модальне вікно `3-Step Zero-Query Visual Pipeline` (`apps/web/src/components/AddWidgetModal.tsx`):
   - *Крок 1*: вибір джерела даних (наприклад, `API Gateway Simulator`) та метрики (наприклад, `http_latency_ms` або `rps`).
   - *Крок 2*: вибір одного з 6 типів візуалізації (наприклад, `Time Series + EMA`), увімкнення параметрів `EMA` та `Z-Score`, перевірка попереднього перегляду графіка в реальному часі.
   - *Крок 3*: задання назви, одиниці виміру та підтвердження створення. Новий віджет додається до `DashboardGrid`, де його можна переміщувати та масштабувати (зміни автоматично зберігаються через `PATCH /api/v1/widgets/batch-layout`).

6. **Додавання нового HTTP-джерела в `SourcesDrawer`**:
   Оператор натискає `Sources` у `TopBar`, відкриваючи бічну панель `Telemetry Data Sources` (`apps/web/src/components/SourcesDrawer.tsx`). У формі `Register New Source` задає назву (наприклад, `Auth Service Health`), обирає тип `http_probe`, вказує URL (наприклад, `https://httpbin.org/status/200`) та інтервал опитування у секундах. Після збереження джерело з’являється у списку, а кнопка ручного пробінгу дозволяє миттєво виконати HTTP-запит і зафіксувати затримку та код відповіді.

7. **Експорт аудит-звіту у PDF, CSV або JSON**:
   У `TopBar` оператор відкриває випадаюче меню `Export Audit` та обирає один із форматів (`PDF`, `CSV` або `JSON`). Система формує запит `GET /api/v1/reports/export?dashboard_id={id}&format={fmt}&time_range={range}` та завантажує готовий аудит-звіт, що містить зведення індексу здоров’я, статистику SLA, перцентилі `P50/P95/P99` та журнал інцидентів.

8. **Перемикання в Kiosk-режим**:
   Для виведення дашборду на настінний монітор ситуаційного центру оператор натискає кнопку `Maximize2` у правому куті `TopBar` або клавішу `F` на клавіатурі. Інтерфейс приховує службові панелі, залишаючи розгорнуту сітку візуалізації.

---

## 3.4. Тестування роботи інформаційної системи

### 3.4.1. Функціональне тестування (автоматизовані тести `pytest`)

Для перевірки коректності бізнес-логіки, математичного рушія, REST API та WebSocket-протоколу розроблено набір автоматизованих тестів у директорії `apps/api/tests/` із використанням `pytest`, `pytest-asyncio`, `httpx.AsyncClient` та `fastapi.testclient.TestClient`.

Запуск розширеного набору тестів виконано командою `pytest` у Docker-контейнері `apps/api`: **усі 19 тестів пройдено успішно (`19 passed in 6.82s`)** (усі деталі наведено в таблиці 3.2 та на рисунку 3.3).

![Результати автоматизованого тестування pytest (19 / 19 пройдено за 6.82 с)](diagrams/ch3_fig3_test_results.png)

*Таблиця 3.2 — Результати функціонального тестування (pytest)*

| № | Файл та назва тесту | Об'єкт перевірки | Очікуваний результат | Фактичний результат |
| :---: | :--- | :--- | :--- | :---: |
| 1 | `test_api_dashboards.py::test_health_and_seeded_dashboard` | `GET /health`, `GET /api/v1/dashboards`, деталі `Mission Control` | Статус `200 OK`, `"status": "ok"`, 1 автосідований дашборд із 6 типами віджетів | **PASSED** |
| 2 | `test_api_dashboards.py::test_dashboard_crud_and_404_envelope` | `POST`, `PATCH`, `DELETE /api/v1/dashboards` та обробка 404 | Створення (`201`), оновлення (`200`), видалення (`204`), `ErrorEnvelope` з кодом `DASHBOARD_NOT_FOUND` | **PASSED** |
| 3 | `test_api_dashboards.py::test_widget_crud_and_batch_layout` | `POST /api/v1/widgets`, `PATCH /api/v1/widgets/batch-layout`, `DELETE` | Створення (`201`), атомарне оновлення координат сітки (`200`), видалення (`204`) та `404` для неіснуючого UUID | **PASSED** |
| 4 | `test_api_metrics.py::test_sources_and_metrics_query_and_spike` | `GET /api/v1/sources`, `POST /api/v1/metrics/query`, `inject-spike`, `alerts` | 4 джерела, $\ge 40$ точок, масив `forecast` (6 точок), $P95 \ge P50$, `sla_percent == 100.0`, сплеск і підтвердження алерту | **PASSED** |
| 5 | `test_api_metrics.py::test_report_exports_json_csv_pdf` | `GET /api/v1/reports/export` у форматах `json`, `csv`, `pdf` | Валідний JSON з полем `health`, CSV із заголовком `"PulseForge Audit Report"`, PDF із сигнатурою `%PDF` | **PASSED** |
| 6 | `test_api_metrics.py::test_external_ingest_endpoint` | `POST /api/v1/ingest` (зовнішній Push-інжест) | Статус `201 Created`, збереження точки в БД та оцінка алертів | **PASSED** |
| 7 | `test_api_metrics.py::test_observability_headers_and_prometheus_metrics` | Заголовки `X-Request-ID`, `X-Process-Time-Ms` та `GET /metrics` | Наявність заголовків трасування та валідний OpenMetrics-вивід `pulseforge_sources_total` | **PASSED** |
| 8 | `test_api_metrics.py::test_local_host_telemetry_collection` | Джерело `local_host` на базі `psutil` | Реальний збір `cpu_percent`, `memory_percent`, `disk_percent` | **PASSED** |
| 9 | `test_math_engine.py::test_compute_ema_spec_example` | `compute_ema([10.0, 20.0, 30.0], period=3)` | Точний збіг зі специфікацією: `[10.0, 15.0, 22.5]` | **PASSED** |
| 10 | `test_math_engine.py::test_compute_ema_edge_cases` | Граничні випадки `compute_ema` | Порожній масив повертає `[]`, `period=0` приводиться до `1` | **PASSED** |
| 11 | `test_math_engine.py::test_compute_z_scores_constant_array` | `compute_z_scores` для константного ряду (`[50.0] * 20`) | Усі Z-score дорівнюють `0.0`, аномалій немає, відсутній `ZeroDivisionError`/`NaN` | **PASSED** |
| 12 | `test_math_engine.py::test_compute_z_scores_monotonic_threshold_and_cold_start` | Монотонність порога $\sigma$ та захист «холодного старту» | Зниження порога з `3.0` до `1.5` не зменшує кількість аномалій; перші 5 точок не маркуються | **PASSED** |
| 13 | `test_math_engine.py::test_compute_percentiles` | `compute_percentiles` | Для `[]` повертає нулі; для `[10..50]` маємо `p50 == 30.0` і $p99 \ge p95 > p50$ | **PASSED** |
| 14 | `test_math_engine.py::test_compute_sla` | `compute_sla` на змішаній вибірці статусів | Порожній список дає `100.0`; змішаний набір (2xx/3xx/None/500/down) дає `60.0%` | **PASSED** |
| 15 | `test_math_engine.py::test_compute_health_index_worked_example` | `compute_health_index` (контрольний числовий приклад) | `health_index == 82.35`, `status == "healthy"`, `latency == 75.0`, `anomaly_rate == 75.0`, `saturation == 60.0` | **PASSED** |
| 16 | `test_math_engine.py::test_compute_health_index_bands_and_clamping` | Діапазони станів `degraded` та `critical` | Коректна класифікація у межах $[50, 80)$ та $[0, 50)$ із обмеженням $[0, 100]$ | **PASSED** |
| 17 | `test_math_engine.py::test_compute_forecast_linear_trend_and_edge_cases` | `compute_forecast` (OLS-прогноз + 95% CI) | Коректна проєкція лінійного тренду (`60, 70, 80`) та межі `lower <= value <= upper` | **PASSED** |
| 18 | `test_ws_live.py::test_websocket_live_handshake_and_what_if` | `/ws/live/{dashboard_id}`: handshake, `set_z_threshold`, `ping` | Отримання `health_update` ($0 \le H \le 100$), перерахунок після `1.8`, відповідь `pong` | **PASSED** |
| 19 | `test_ws_live.py::test_websocket_rejects_unknown_dashboard` | Підключення WS до неіснуючого `dashboard_id` | Відхилення з кодом закриття `1008` (Policy Violation) | **PASSED** |

### 3.4.2. Нефункціональне тестування

Нефункціональне тестування охоплювало перевірку сумісності типів і збірки клієнтської частини, контейнеризації сервісів, доступності мережевих ендпоінтів та відмовостійкості при роботі без зовнішньої СКБД. Узагальнені результати наведено в таблиці 3.3.

*Таблиця 3.3 — Результати нефункціонального тестування системи*

| № | Характеристика / критерій | Метод перевірки | Спостережуваний результат | Статус |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **Статична типізація TypeScript та production-збірка Frontend** | Виконання `npm run build` (`tsc && vite build`) у `apps/web` | Компіляція TypeScript без помилок, формування оптимізованого бандла Vite за **21.12 с** | **Пройдено** |
| 2 | **Контейнеризація та оркестрація** | Запуск `docker compose up -d --build` (`db`, `api`, `web`) | Успішна збірка образів `python:3.13-slim`, `node:20-alpine` та старт `postgres:16-alpine` з проходженням `healthcheck` | **Пройдено** |
| 3 | **Доступність API та клієнтського UI** | HTTP-запити до `:8000/health`, `:8000/api/v1/dashboards`, `:5173` | `/health` повертає `200 OK`, `/api/v1/dashboards` повертає JSON-масив дашбордів, SPA завантажується на `:5173` | **Пройдено** |
| 4 | **Автономність розгортання (Zero-Config Fallback)** | Запуск `apps/api` без змінної `DATABASE_URL` | Автоматичне переключення на `sqlite+aiosqlite:///./pulseforge.db` із автостворенням таблиць та сідінгом | **Пройдено** |
