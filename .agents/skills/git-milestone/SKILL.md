---
name: git-milestone
description: Git branching and Conventional Commits workflow for PulseForge. Use when initializing milestones, committing specs, features, tests, or docs.
---

# Git Milestone Workflow

1. **Branching**:
   - `main` — stable, tested state.
   - `spec/<topic>` — specification and architecture updates.
   - `feat/<topic>` — feature implementation + tests.
   - `docs/<topic>` — coursework documentation updates.
2. **Conventional Commits**:
   - `chore: ...` (repo setup, configs)
   - `spec: ...` (SDD specs in `docs/specs/`)
   - `feat(api): ...` / `feat(web): ...`
   - `test: ...`
   - `docs(coursework): ...`
3. Always run `git status` and verify no secrets (`.env`) or build artifacts (`node_modules`, `__pycache__`, `.venv`) are committed.
