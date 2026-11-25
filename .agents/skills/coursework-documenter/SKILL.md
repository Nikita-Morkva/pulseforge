---
name: coursework-documenter
description: Parallel coursework documentation skill aligned with NU Lviv Polytechnic ASU guidelines. Use after completing any spec, feature, or test run to record materials for the final explanatory note (пояснювальна записка).
---

# Coursework Documenter (НУ «Львівська політехніка», каф. АСУ)

Whenever a milestone or feature is completed, update `docs/coursework/` in **Ukrainian** following the методичка structure:
- `docs/coursework/00-tz.md` — Технічне завдання (Додаток В).
- `docs/coursework/01-theory-and-analogs.md` — Розділ 1: аналіз предметної області, порівняння аналогів (Grafana, Datadog, Kibana, PulseForge), обґрунтування стеку.
- `docs/coursework/02-design-and-math.md` — Розділ 2: структура БД (ER-діаграма Mermaid), математична модель (формули EMA, Z-score, SLA, перцентилі, Health Index), алгоритми, структура інтерфейсу та звітних форм.
- `docs/coursework/03-manual-and-testing.md` — Розділ 3: мінімальні вимоги, інструкція встановлення, тестовий приклад, таблиці функціонального та нефункціонального тестування.
- `docs/coursework/references.md` — Список літератури (мінімум 15 джерел за ДСТУ 8302:2015 або IEEE).

Rules:
- Record ONLY verified facts, exact file paths, real formulas, and observed test results.
- Include Mermaid diagrams (`erDiagram`, `flowchart`, `sequenceDiagram`) so they can be exported into the final Word/LaTeX document.
