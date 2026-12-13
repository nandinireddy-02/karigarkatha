# KarigarKhata — Deep Forensic Error, Bug & Edge-Case Audit Report

**Audit Date:** 2026-12-13  
**Git Branch:** `arun`  
**Audit Mode:** 100% Read-Only Forensic Scan (Zero source or `.env` files modified; zero secrets printed)

---

## 1. Error Count Summary Dashboard

| Severity | Count | Category Description |
| :--- | :---: | :--- |
| **P0 — Critical** (Crashes / Broken Live Features) | **0** | Frontend `tsc --noEmit` (`0` errors), `vite build` (`0` errors), `compileall` (`0` errors), and all active user-facing endpoints return `HTTP 200`. |
| **P1 — High** (Silent Failures / Data Loss / Security / DB / Packaging) | **6** | PostgreSQL `Connection refused` (11 legacy pytest errors + `localStorage`-only business data), missing critical packages in `requirements.txt`, `rtp_bridge.end_session()` double-persist overwriting `contact_name`/`context` with `"Local Caller"` + unfreed `_recording_pcm`, test pollution into live `call_rag_index.json`, unauthenticated Voice/Ops/OTP routes, and silent RAG/file-corruption swallowing. |
| **P2 — Medium** (Edge Cases / Race Conditions / Schema & Route Issues) | **9** | Non-atomic JSON writes (crash/reload corruption risk), `toDate()` in `store.ts:551` passing `Invalid Date` into `.toISOString()` (`RangeError` crash risk), 10/20 `call_logs.json` entries saved as `"Local Caller"` (5 with `duration_seconds: 0`), in-memory `_active_otps` lost on reload, legacy duplicate `Voice-call-ai Agent copy/frontend/` directory, hardcoded `SECRET_KEY`/`DEFAULT_ADMIN_PASSWORD` fallback defaults in `config.py`, missing `.catch()` error surfacing in UI pollers, `GET /api/karigar-voice/calls` `404` vs `/call-logs`, and `pytest` `--noconftest` dependency. |
| **P3 — Low** (Warnings / Code Smells / Bundle Size) | **5** | 33 `oxlint` React hook/compiler warnings, Vite `934.20 kB` JS bundle chunk warning, `pytest-asyncio` loop-scope warning, Python `audioop` deprecation warning, and unbounded `_caller_names` dict in `lyzr_voice_pipeline.py`. |

---

## 2. Complete Error & Bug Registry

### P1 — High Severity Issues

#### `ERR-01` (`P1`) — Database: PostgreSQL Offline & 11 Failing Legacy DB Tests
- **Layer:** Database / Backend
- **Location:** `Voice-call-ai Agent copy/backend/app/main.py:30-34`, `Voice-call-ai Agent copy/backend/tests/conftest.py`
- **Evidence:**
  - Live Uvicorn startup log (`task-2796.log:6-53`):
    `psycopg2.OperationalError: connection to server at "localhost" (127.0.0.1), port 5432 failed: Connection refused`
  - Running `pytest tests/test_api.py -v` (with `conftest.py`) failed with **11 setup `ERROR`s** across `test_api.py`, `test_asterisk.py`, `test_integrations.py`, and `test_multilingual.py` because `voice_ai_call_agent_test` on port `5432` is unreachable.
- **Root Cause & User Impact:** PostgreSQL is not running locally. Startup catches the error so the app boots, **but** all core business state (Orders, Karigars, Gold Ledger, Settlements, Customer Phones, Shop Auth) is trapped in browser `localStorage` (`src/data/store.ts:538`, key `karigarkhata-shop`) and disappears on cache clear or device switch.
- **Recommended Fix:** Start PostgreSQL (or add a SQLite fallback `DATABASE_URL`), run Alembic migrations, and update `tests/conftest.py` to use an isolated in-memory/temp SQLite DB for tests.

#### `ERR-02` (`P1`) — RAG / Testing: Pytest Polluted Live `backend/data/call_rag_index.json`
- **Layer:** RAG / Testing
- **Location:** `Voice-call-ai Agent copy/backend/tests/test_voice_pipeline.py:305`, `Voice-call-ai Agent copy/backend/app/services/speech/call_history_store.py:63-67`
- **Evidence:**
  - Data integrity check: `call_logs.json` has `20` records, whereas `call_rag_index.json` has `21` records, with `orphan_rag_calls_not_in_call_logs: {'call-auto-end'}`.
- **Root Cause & User Impact:** `test_pin_to_pin_gold_record_tts_speed_and_auto_hangup` calls `rtp_bridge._persist_active_call_log()` with `call_id="call-auto-end"`, which triggered `call_history_store.upsert_call_log()` -> `call_memory_rag.index_call_record()` against the **real** `data/call_rag_index.json` on disk.
- **Recommended Fix:** In `call_history_store.py`, skip indexing into production `call_rag_index.json` when `os.getenv("PYTEST_CURRENT_TEST")` is set (or redirect `call_memory_rag._index_path` in `test_voice_pipeline.py` to `tmp_path`).

#### `ERR-03` (`P1`) — Backend Security: Unauthenticated Voice, Ops Agent, and OTP Routes
- **Layer:** Backend / Security
- **Location:** `Voice-call-ai Agent copy/backend/app/api/routes/karigar_voice.py`, `ops_agent.py`, `otp.py`
- **Evidence:** `grep -L "Depends(get_current" app/api/routes/*.py` shows `auth.py`, `calls.py`, `customers.py`, `dashboard.py`, and `settings.py` enforce `Depends(get_current_user)`, while `karigar_voice.py`, `ops_agent.py`, and `otp.py` have **zero** authentication dependencies.
- **Root Cause & User Impact:** Any caller able to reach port `8000` can originate local AI calls, trigger WhatsApp/SMS messages, read masked phone numbers/audit trails, or send SMS OTPs without a bearer token.
- **Recommended Fix:** Add `Depends(get_current_user)` (or an internal `X-API-Key` / session guard) on mutating & audit endpoints when `APP_ENV=production`.

#### `ERR-04` (`P1`) — Backend Silent Failure: Swallowed Exceptions Resetting / Hiding RAG & Persistence Errors
- **Layer:** Backend / RAG
- **Location:**
  - `Voice-call-ai Agent copy/backend/app/services/rag/call_memory_rag.py:281-282` (`_load_index_unlocked` catches `Exception: pass` and returns an empty index)
  - `Voice-call-ai Agent copy/backend/app/services/speech/call_history_store.py:67-68` (`except Exception: pass` around RAG indexing)
  - `Voice-call-ai Agent copy/backend/app/integrations/telephony/asterisk_ari_listener.py:57,185,189`
  - `Voice-call-ai Agent copy/backend/app/services/ops_agent/scheduler.py:207`, `task_tools.py:69`, `sms_gateway.py:96`, `lyzr_voice_pipeline.py:811`
- **Root Cause & User Impact:** If `call_rag_index.json` or `call_logs.json` hits a transient JSON parse error or disk error, `_load_index_unlocked()` silently returns `{}` and the next write **overwrites** all 21+ indexed calls with an empty store; indexing errors in `call_history_store` leave zero log trace.
- **Recommended Fix:** Log `logger.exception(...)` in every catch block, and back up corrupt JSON (`*.corrupt.<ts>`) before resetting instead of silently returning empty state.

#### `ERR-05` (`P1`) — Packaging / Deployment: Critical Runtime Dependencies Missing from `requirements.txt`
- **Layer:** Backend / Packaging
- **Location:** `Voice-call-ai Agent copy/backend/requirements.txt`
- **Evidence:** Cross-checking all third-party imports in `app/` against `requirements.txt` shows **9 imported packages missing**: `av` (PyAV), `edge-tts`, `faster-whisper`, `numpy`, `websockets`, `kokoro-onnx`, `onnxruntime`, `piper`, `piper-tts`.
- **Root Cause & User Impact:** Packages were installed directly into `.venv` during development without updating `requirements.txt`. A fresh `pip install -r requirements.txt` on a new server/container will fail on startup (`ModuleNotFoundError`).
- **Recommended Fix:** Add all active runtime packages (`av`, `edge-tts`, `faster-whisper`, `numpy`, `websockets`, plus optional TTS deps) to `requirements.txt` (or split `requirements-voice.txt`).

#### `ERR-17` (`P1`) — Voice State Bug: `rtp_bridge.end_session()` Double-Persist Overwrites `contact_name` & `context` with `"Local Caller"`
- **Layer:** Voice / Telephony
- **Location:** `Voice-call-ai Agent copy/backend/app/integrations/telephony/rtp_bridge.py:206, 253-313`
- **Evidence:**
  - `end_session()` (line 294) calls `self._persist_active_call_log()` and then sets `self.contact_name = None`, `self.context = None` (lines 300-301), **without clearing `self.call_turns` or `self._recording_pcm`**.
  - On the next call, `configure_session()` (line 206) calls `self.end_session()` again. Because `self.call_turns` is still non-empty, `_persist_active_call_log()` runs a **second time** with `self.contact_name=None` -> overwriting the previous call's `contact_name` in `call_logs.json` with `"Local Caller"` and `context: ""` (directly observed on `1797142337.8`). `self._recording_pcm` also stays in RAM after `end_session()` until the next `configure_session()`.
- **Recommended Fix:** Clear `self.call_turns.clear()`, `self._recording_pcm.clear()`, and `self.mode = "echo"` at the end of `end_session()` so `_persist_active_call_log()` is strictly once-per-call and audio buffers are freed immediately.

---

### P2 — Medium Severity Issues

#### `ERR-05` (`P2`) — Backend Concurrency: Non-Atomic JSON Writes
- **Layer:** Backend / Storage
- **Location:** `call_history_store.py:31`, `call_memory_rag.py:287`, `ops_agent/audit_store.py`, `otp/otp_service.py`
- **Evidence:** All JSON stores write directly via `Path.write_text(...)` under an in-process `threading.Lock()`.
- **Root Cause & User Impact:** Under `uvicorn --reload` or sudden process termination (e.g., `SIGKILL` / exit `137`), a direct `write_text()` can truncate a JSON file mid-write.
- **Recommended Fix:** Write to `path.with_suffix(".tmp")` + `os.replace(tmp_path, path)` for atomic POSIX replacement.

#### `ERR-06` (`P2`) — Voice / Data Quality: 10 of 20 `call_logs.json` Records Saved as `"Local Caller"`
- **Layer:** Voice / Data Integrity
- **Location:** `Voice-call-ai Agent copy/backend/data/call_logs.json`, `rtp_bridge.py:270`
- **Evidence:** Python audit found `10 / 20` entries in `call_logs.json` have `contact_name: "Local Caller"` and `context: ""` (e.g., `1797139931.4`, `1797142337.8`), even though the AI greeting inside `turns[0]` addressed `"Namaste Suresh"`.
- **Root Cause & User Impact:** Calls initiated without `contact_name` in the session (or after `end_session()` resets `self.contact_name = None` before a late upsert) lose Karigar attribution in `call_logs.json`. (`call_memory_rag.py` mitigates this by extracting the name from `turns[0]`, but `call_logs.json` itself still stores `"Local Caller"`.)
- **Recommended Fix:** In `rtp_bridge.py` / `call_history_store.py`, preserve `contact_name` and `context` from existing records or extract from `turns[0]` on save.

#### `ERR-07` (`P2`) — Frontend Silent Catches in Live Pollers
- **Layer:** Frontend
- **Location:** `src/features/ops-agent/OpsAgentPage.tsx:356,376,434,443`, `src/people/KarigarProfile.tsx:600`
- **Evidence:** Five `fetch(...)` / API calls terminate in `.catch(() => {})`.
- **Root Cause & User Impact:** If the FastAPI backend is down or returns `500`, the UI silently ignores the error instead of showing a subtle offline/retry indicator.
- **Recommended Fix:** Surface a non-intrusive connection-status badge when polling fails consecutively.

#### `ERR-08` (`P2`) — API Route Naming Confusion (`/api/karigar-voice/calls` vs `/call-logs`)
- **Layer:** API Contract
- **Location:** `Voice-call-ai Agent copy/backend/app/api/routes/karigar_voice.py:116`
- **Evidence:** `GET /api/karigar-voice/calls` returns `404 Not Found`; the live endpoint is `GET /api/karigar-voice/call-logs` (`200 OK`). All frontend `fetch()` calls in `src/data/callHistory.ts:142` correctly use `/api/karigar-voice/call-logs`.
- **Recommended Fix:** Document `/api/karigar-voice/call-logs` in API docs or optionally add `/calls` as a route alias if external consumers expect it.

#### `ERR-09` (`P2`) — Pytest Requires `--noconftest` for Unit Suites
- **Layer:** Testing
- **Location:** `Voice-call-ai Agent copy/backend/tests/conftest.py`
- **Evidence:** Running `pytest` without `--noconftest` fails on unit tests that don't need DB if `conftest.py` eagerly initializes PostgreSQL fixtures, whereas `pytest -v --noconftest` passes `51 / 51` non-DB tests (`call_rag`, `voice_pipeline`, `ops_agent`, `otp_service`, `asterisk` unit tests, `multilingual` unit tests).
- **Recommended Fix:** Scope DB engine creation in `conftest.py` lazily to DB-marked tests or use SQLite for test sessions.

#### `ERR-10` (`P2`) — OTP Reliability: Active OTP Challenges Stored Only In-Memory
- **Layer:** Backend / OTP
- **Location:** `Voice-call-ai Agent copy/backend/app/services/otp/otp_service.py:107,217` (`self._active_otps`)
- **Root Cause & User Impact:** While `otp_audit.json` persists completed/audit records, active 300-second OTP challenges (`otp_hash`, `attempts`) exist only in RAM. Any `uvicorn --reload` or worker restart wipes pending OTPs mid-flow, forcing Karigars/owners to re-request OTP.
- **Recommended Fix:** Persist active OTP records with `expires_at` to a small JSON store (or Redis/SQL) and clean up expired entries on load.

#### `ERR-11` (`P2`) — Repo Hygiene: Stale Duplicate Frontend (`Voice-call-ai Agent copy/frontend/`)
- **Layer:** Frontend / Repo Structure
- **Location:** `Voice-call-ai Agent copy/frontend/` (including `src/pages/CustomersPage.tsx` flagged by `oxlint`)
- **Root Cause & User Impact:** An older standalone frontend copy remains inside `Voice-call-ai Agent copy/`, triggers linter warnings during `npm run lint`, and risks developers editing the wrong UI tree.
- **Recommended Fix:** Exclude `Voice-call-ai Agent copy/frontend/` from root `oxlint` config or archive/remove it if no longer needed.

#### `ERR-18` (`P2`) — Frontend Hydration Crash Risk: `toDate()` Returns `Invalid Date` for Corrupt `localStorage` Strings
- **Layer:** Frontend / State Hydration
- **Location:** `src/data/store.ts:551` (`toDate`), consumed by `.toISOString()` in `DeadlinesPage.tsx:61`, `KarigarAutoPilotPanel.tsx:86`, `KarigarProfile.tsx:131`, `Screen34CustomerUpdate.tsx:111`
- **Root Cause & User Impact:** `toDate` checks `v ? new Date(String(v)) : undefined`, which returns an `Invalid Date` instance (truthy!) for malformed strings; subsequent `.toISOString()` calls throw `RangeError: Invalid time value` and crash the view.
- **Recommended Fix:** Return `undefined` when `Number.isNaN(d.getTime())` inside `toDate()`.

#### `ERR-19` (`P2`) — Backend Config: Hardcoded Fallback `SECRET_KEY` & `DEFAULT_ADMIN_PASSWORD`
- **Layer:** Backend / Security
- **Location:** `Voice-call-ai Agent copy/backend/app/core/config.py:20,23` (`SECRET_KEY = "dev-secret-change-in-production"`, `DEFAULT_ADMIN_PASSWORD = "Admin@12345"`)
- **Root Cause & User Impact:** No startup guard rejects default secrets when `APP_ENV=production`.
- **Recommended Fix:** Raise a startup `RuntimeError` if `APP_ENV == "production"` and `SECRET_KEY` or `DEFAULT_ADMIN_PASSWORD` matches the dev default.

---

### P3 — Low Severity Warnings

#### `ERR-12` (`P3`) — 33 `oxlint` React Hook / Compiler Warnings (`0` Errors)
- **Location:** `src/features/ops-agent/OpsAgentPage.tsx` (missing `useEffect` deps `activeOrder`, `wastageOrder`), `src/people/KarigarProfile.tsx:76,100` (`set-state-in-effect`, `preserve-manual-memoization`), `Voice-call-ai Agent copy/frontend/src/pages/CustomersPage.tsx:47` (legacy copy).
- **Fix:** Clean up hook dependency arrays and derive message templates via event handlers instead of synchronous `setState` in `useEffect`.

#### `ERR-13` (`P3`) — Vite Main Bundle Size Advisory (`934.20 kB` > `500 kB`)
- **Location:** `src/app/router.tsx` (`npm run build` output: `dist/assets/index-CZ6gfNMf.js 934.20 kB │ gzip: 267.01 kB`).
- **Fix:** Add route-level `React.lazy()` + `Suspense` for heavy pages (`OpsAgentPage`, `SettlementDetailPage`, `VoiceAiAgentPage`).

#### `ERR-14` (`P3`) — Pytest `asyncio_default_fixture_loop_scope` Warning
- **Location:** `Voice-call-ai Agent copy/backend/pyproject.toml` (`PytestDeprecationWarning` on every pytest run).
- **Fix:** Add `asyncio_default_fixture_loop_scope = "function"` to `pyproject.toml`.

#### `ERR-15` (`P3`) — Python 3.11 `audioop` Deprecation Warning
- **Location:** `Voice-call-ai Agent copy/backend/app/integrations/telephony/rtp_bridge.py:2` (`'audioop' is deprecated and slated for removal in Python 3.13`).
- **Fix:** Plan migration to `audioop-lts` or `numpy` μ-law conversion before upgrading Python beyond 3.12.

#### `ERR-16` (`P3`) — Unbounded `_caller_names` Dict in `lyzr_voice_pipeline.py`
- **Location:** `Voice-call-ai Agent copy/backend/app/services/speech/lyzr_voice_pipeline.py:324` (`self._caller_names: dict[str, str] = {}`).
- **Fix:** Cap size (e.g., LRU / `collections.OrderedDict` max 500 entries) or clear on `end_session()`.

---

## 3. Live Endpoint & Data Integrity Audit Table

### Live HTTP Endpoints
| Endpoint | HTTP Status | Health / Response Summary |
| :--- | :---: | :--- |
| `GET /api/ops-agent/status` | **200** | `whatsapp_configured: true` (`v25.0`), `sms_gateway_configured: true`, `scheduler_running: true`, `tracked_jobs_count: 21`, `total_audit_entries: 149` |
| `GET /api/ops-agent/audit` | **200** | Valid JSON; `entries` array (`50` returned) |
| `GET /api/ops-agent/autopilot/latest-call?karigar_name=Suresh&order_id=%23A-118` | **200** | `found: true`, `call_id: "1797139486.0"`, `karigar_name: "Suresh Das"` |
| `GET /api/karigar-voice/rtp-stats` | **200** | `ari_ws_connected: true`, `rtp.listening: true` (`0.0.0.0:40000`), `lyzr_configured: true` |
| `GET /api/karigar-voice/rag-memory?karigar_name=Suresh` | **200** | `total_indexed_calls: 21`, `matched_calls_count: 9`, `delay_count: 1`, `last_promised_deadline: "Tomorrow morning"`, `latency_ms: 6.98` |
| `GET /api/karigar-voice/call-logs` | **200** | Valid JSON; `20` call records |
| `GET /api/karigar-voice/calls` | **404** | `{"detail": "Not Found"}` (actual endpoint is `/call-logs`) |
| `GET /api/otp/status` | **200** | `provider: "android_sms_gateway"`, `gateway_configured: true`, `total_verified: 12` |
| `GET http://localhost:5173/app` (+ `/ops-agent`, `/accounts/suresh`, `/karigars/suresh`) | **200** | Vite dev server serving SPA cleanly |

### Backend Data & Audio Integrity (`Voice-call-ai Agent copy/backend/data/`)
| File / Directory | Valid JSON? | Size / Count | Integrity Notes |
| :--- | :---: | :--- | :--- |
| `call_logs.json` | **Yes** | `35,806 B` (`20` records) | `0` missing WAV files (`17` have `audio_url`, `3` older/seeded have empty `audio_url`); `10` labeled `"Local Caller"` |
| `recordings/*.wav` | N/A | `17` files (`8,094,028 B`) | All `17` `audio_url` references in `call_logs.json` resolve to real `.wav` files on disk |
| `call_rag_index.json` | **Yes** | `269,854 B` (`21` calls, `57` chunks) | `1` orphan test record (`'call-auto-end'`) from `test_voice_pipeline.py` |
| `ops_agent_audit.json` | **Yes** | `89,625 B` (`149` entries) | Clean |
| `ops_autopilot_state.json` | **Yes** | `10,188 B` (`5` keys) | Clean |
| `ops_scheduled_jobs.json` | **Yes** | `10,986 B` (`4` keys / `21` jobs) | Clean |
| `otp_audit.json` | **Yes** | `5,836 B` (`12` entries) | Clean |
| `karigar_work_records.json` | **Yes** | `771 B` (`2` records) | Clean |
| `karigar_call_logs.json` | **Yes** | `1,747 B` (`2` records) | Legacy store |

---

## 4. Prioritized Fix Roadmap

1. **Fix `ERR-02` & `ERR-05` (P1) First (10 mins):** Guard `call_history_store.py` against indexing into live `call_rag_index.json` when `PYTEST_CURRENT_TEST` is set, remove `'call-auto-end'` via `POST /api/karigar-voice/rag-reindex`, and add missing runtime packages (`av`, `edge-tts`, `faster-whisper`, `numpy`, `websockets`) to `requirements.txt`.
2. **Fix `ERR-04` & `ERR-05/06/10` (P1/P2) (20 mins):** Replace direct `write_text()` calls with atomic temp-file + `os.replace()`, log exceptions instead of silent `pass`, persist `_active_otps`, and preserve `contact_name` on `call_logs.json` saves.
3. **Fix `ERR-01` & `ERR-09` (P1/P2) (30–60 mins):** Start PostgreSQL (or configure SQLite fallback) and update `tests/conftest.py` so all 62 backend tests pass with a single `pytest` command.
4. **Fix `ERR-03` (P1) (20 mins):** Add production auth guards on `karigar_voice.py`, `ops_agent.py`, and `otp.py`.
5. **Fix `ERR-07`, `ERR-11`, `ERR-12..16` (P2/P3) (20 mins):** Clean up `oxlint` warnings, exclude/remove stale `Voice-call-ai Agent copy/frontend/`, add `React.lazy()` route splitting, and set `asyncio_default_fixture_loop_scope = "function"` in `pyproject.toml`.
