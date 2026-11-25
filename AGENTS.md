# PulseForge — Monitoring Dashboard Builder

> **Coursework Project**: «Конструктор дашбордів моніторингу» (НУ «Львівська політехніка», каф. АСУ, спеціальність 122 «Комп’ютерні науки»).

## 1. Tech Stack
- **Frontend (`apps/web`)**: React + TypeScript + Vite + Tailwind CSS + shadcn/ui + `react-grid-layout` + Apache ECharts (`echarts`) + `lucide-react`.
- **Backend (`apps/api`)**: Python 3.11+ + FastAPI + SQLAlchemy 2.0 (async) + Pydantic v2 + WebSockets + `numpy` (math engine) + `httpx` (HTTP endpoint prober) + `pytest`.
- **Database**: PostgreSQL 16 (via `docker-compose.yml`), with SQLite (`aiosqlite`) fallback for zero-config local runs.

## 2. Spec-Driven Development (SDD) Workflow
Every feature MUST follow this strict sequence:
1. **Spec**: Create or update the specification in `docs/specs/` before writing implementation code.
2. **Implement**: Build backend (`apps/api`) and frontend (`apps/web`) strictly matching the spec.
3. **Verify**: Run automated tests (`pytest` / `vitest` / build check) and verify UI/API behavior.
4. **Document (Parallel Coursework)**: Update `docs/coursework/` with architecture decisions, formulas, DB schema notes, and test results in Ukrainian (aligned with the university методичка).
5. **Git**: Commit with Conventional Commits (`spec:`, `feat:`, `fix:`, `docs:`, `test:`).

## 3. Repository Structure
- `apps/web/` — Frontend SPA
- `apps/api/` — Python FastAPI backend
- `docs/specs/` — SDD specifications (`00-architecture.md`, `01-database-schema.md`, etc.)
- `docs/coursework/` — Parallel coursework materials in Ukrainian (ТЗ, розділи 1–3, діаграми, тести, джерела)
- `.agents/skills/` — Project-specific agent skills

## 4. Coding & Visual Standards
- **Visuals**: Mission-control dark-first aesthetic, clean typography, smooth ECharts animations, responsive drag-and-drop grid, zero clutter.
- **Python**: Type hints everywhere, async endpoints, clean service layer, docstrings on public functions/classes.
- **TypeScript**: Strict mode, shared API response types, reusable widget components.
