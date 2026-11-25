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
3. **Spec Format**:
   - Purpose & scope
   - Data models / schemas / exact field types
   - API / WS payloads with JSON examples
   - Acceptance criteria & test cases
4. **Implement & Verify**: Only write code in `apps/api` or `apps/web` after the spec is written, then verify against acceptance criteria.
