---
name: docker-verify
description: Verification runbook for PulseForge using Docker Compose when host Node/Python binaries are unavailable or isolated.
---

# Docker-First Verification Runbook

1. **Docker Daemon Access**: On Windows, Docker Desktop named pipes require `BypassSandbox: true` in `run_command`.
2. **Backend Tests**:
   ```powershell
   docker compose exec -T api pytest -v
   ```
   If `requirements.txt` changed, rebuild `api` first:
   ```powershell
   docker compose up -d --build api
   ```
3. **Frontend Typecheck & Production Build**:
   ```powershell
   docker compose exec -T web npm run build
   ```
   Remember: Vite client env (`import.meta.env`) requires `apps/web/src/vite-env.d.ts`.
4. **Live Endpoint Smoke Check**:
   - `GET http://localhost:8000/health` -> `200 OK`
   - `GET http://localhost:8000/metrics` -> `200 OK` (OpenMetrics text)
   - `GET http://localhost:5173` -> `200 OK`
