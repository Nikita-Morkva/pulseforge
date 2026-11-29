---
name: sdd-workflow
description: Spec-Driven Development workflow for PulseForge. Use before designing or implementing any new module, API endpoint, database table, or UI feature.
---

# Spec-Driven Development (SDD) Workflow

1. **Check Existing Specs**: Read relevant files in `docs/specs/` before proposing changes.
2. **Author / Update Spec**:
   - Architecture & modules -> `docs/specs/00-architecture.md`
   - Database tables & relations -> `docs/specs/01-database-schema.md`
   - REST & WebSocket contracts -> `docs/specs/02-api-and-ws.md`
   - Math & Anomaly Detection -> `docs/specs/03-math-model.md`
   - UI Builder & Widgets -> `docs/specs/04-ui-builder.md`
3. **Reusable Mermaid Templates** (for both SDD specs and Coursework docs):
   - **Data Flow**: `flowchart LR` with subgraphs for `External`, `API`, `DB`, `Web`.
   - **Database**: `erDiagram` with `||--o{` cardinality and PK/FK annotations.
   - **Real-time Lifecycle**: `sequenceDiagram` with `autonumber` and `loop`/`alt` blocks.
4. **Sync Rule**: Whenever a new endpoint or math model is added, update the corresponding `docs/specs/*.md` file in the same milestone.
5. **Implement & Verify**: Only write code in `apps/api` or `apps/web` after the spec is updated, then verify with `docker-verify`.
