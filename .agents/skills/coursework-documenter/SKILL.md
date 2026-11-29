---
name: coursework-documenter
description: Parallel coursework documentation skill aligned with NU Lviv Polytechnic ASU guidelines. Use after completing any spec, feature, or test run to record materials for the final explanatory note (пояснювальна записка).
---

# Coursework Documenter (НУ «Львівська політехніка», каф. АСУ)

Whenever a milestone or feature is completed, update `docs/coursework/` in **Ukrainian** following the методичка structure:
- `docs/coursework/00-abbreviations-and-intro.md` — Перелік скорочень + Вступ.
- `docs/coursework/00-tz.md` — Технічне завдання (Додаток В).
- `docs/coursework/01-theory-and-analogs.md` — Розділ 1: предметна область, аналоги, обґрунтування стеку.
- `docs/coursework/02-design-and-math.md` — Розділ 2: БД (ER-діаграма), математична модель (EMA, Z-score, SLA, перцентилі, Health Index, Forecasting), алгоритми, UI та звітні форми.
- `docs/coursework/03-manual-and-testing.md` — Розділ 3: мінімальні вимоги, встановлення, контрольний приклад, таблиці тестування.
- `docs/coursework/04-conclusions.md` — Висновки.
- `docs/coursework/references.md` — Список літератури (15+ джерел за ДСТУ 8302:2015).

## Automated Document Build Pipeline
- Render Mermaid diagrams to PNG (`docs/coursework/diagrams/`) and compile `docs/coursework/PulseForge_Coursework_Note.docx`:
  ```powershell
  docker run --rm -v "${PWD}:/work" -w /work python:3.13-slim sh -c "pip install --no-cache-dir -q python-docx httpx && python scripts/build_coursework_docx.py"
  ```

Rules:
- Record ONLY verified facts, exact file paths, real formulas, and observed test results.
