# KarigarKhata — Project Health & Architecture Audit Report

**Audit Date:** 2026-12-13  
**Git Branch:** `arun`  
**Audit Scope:** Full-stack live verification (Frontend `src/`, Backend `Voice-call-ai Agent copy/backend/`, Integrations, Storage, and Automated Test Suites)  
**Security Note:** Zero secrets, tokens, or passwords are included in this report.

---

## 1. Executive Summary & Overall Health Scorecard

**KarigarKhata** is a voice-first AI workshop operations & gold ledger platform built for Indian jewellery workshops. It pairs a **React + TypeScript + Vite** frontend (unified forest-green theme) with a **FastAPI** backend orchestrating **Asterisk ARI** local telephony, **Lyzr AI**, **Edge-TTS + PyAV**, a **4-Layer Hybrid Call-Memory RAG Engine**, an autonomous **2-second Call-to-WhatsApp Auto-Dispatcher**, and an **Android SMS Gateway OTP** verification flow.

| Domain | Rating | Status | Evidence Summary |
| :--- | :--- | :--- | :--- |
| **Frontend (`src/`)** | **9.5 / 10** | Healthy | `tsc -b && vite build` passed in `1.95s` (3,044 modules, 0 errors); live Vite route `HTTP 200` on `localhost:5173`. |
| **Backend (`FastAPI`)** | **9.0 / 10** | Healthy | **37 / 37** pytest cases passed in `1.75s`; all inspected endpoints return `HTTP 200`. |
| **AI & 4-Layer RAG** | **9.5 / 10** | Healthy | `call_rag_index.json` (`269,854 B`, 21 indexed calls) serving grounded pre-call briefs in `6.98 ms`. |
| **Telephony (Asterisk ARI + RTP)** | **9.5 / 10** | Healthy | `ari_ws_connected: true`, RTP listening on `0.0.0.0:40000`, 17 `.wav` recordings (`8,094,028 B`) on disk. |
| **Cloud / Multi-Device Readiness** | **6.5 / 10** | Local-First | PostgreSQL (`127.0.0.1:5432`) is not running; core business CRUD uses browser `localStorage` and backend JSON files. |

---

## 2. Complete Feature Inventory (Core vs. Advanced Features)

### Core Features

| Feature | Working Properly? | Real Verification Proof |
| :--- | :--- | :--- |
| **Orders & Deadlines Tracking** (`/app/deadlines`) | **Yes** | Compiled cleanly in `npm run build`; persisted in Zustand (`karigarkhata-shop` `localStorage` key). |
| **Karigar Directory & Profiles** (`/app/people`, `/app/karigars/:id`) | **Yes** | Per-Karigar `Auto-Pilot` & `Call History` panels build and render cleanly; synced with backend call logs. |
| **Gold Handover & Settlement** (`/app/handover`, `/app/accounts`, `/app/accounts/:id`) | **Yes** | Dedicated `SettlementDetailPage` + `MonthBill` component compiled with 0 TS errors. |
| **8-Language Switcher & Dark/Light Mode** | **Yes** | Configured in `src/data/store.ts` & `src/data/themeStore.ts` (`karigarkatha_theme_v1`), verified in production build. |
| **Super Admin & Audit Logs** (`/app/admin`) | **Yes** | Reads live backend audit trail (`GET /api/ops-agent/audit` returned `HTTP 200`, 50 latest entries displayed / 149 total in `ops_agent_audit.json`). |

### Advanced / Flagship Features

| Feature | Working Properly? | Real Verification Proof |
| :--- | :--- | :--- |
| **1. 4-Layer Hybrid Call-Memory RAG Engine** (`0.55 Dense + 0.25 BM25 + 0.20 Recency`, Strict Isolation, Temporal Delay Tracking, 0ms Pre-Call Injection) | **Yes** | `tests/test_call_rag.py` (4/4 passed); live `GET /api/karigar-voice/rag-memory?karigar_name=Suresh` returned `21` total indexed calls, `9` matched calls, `delay_count: 1`, `last_promised_deadline: "Tomorrow morning"`, `unresolved_questions`, in `6.98 ms`. |
| **2. Real-Time Voice AI Call Agent** (Asterisk ARI, Edge-TTS + PyAV, 0ms `prewarm_greeting()`, `[END_CALL]` auto-hangup) | **Yes** | `tests/test_voice_pipeline.py` (10/10 passed); `GET /api/karigar-voice/rtp-stats` confirmed `ari_ws_connected: true`, `lyzr_configured: true`, RTP listening on port `40000`; 17 `.wav` call recordings saved on disk. |
| **3. Autonomous 2-Second Call-to-WhatsApp Auto-Dispatcher** (Zero-hallucination spoken-fact synthesis, Meta WhatsApp Cloud API v25.0) | **Yes** | `tests/test_ops_agent.py` (17/17 passed); `GET /api/ops-agent/status` confirmed `whatsapp_configured: true`, `whatsapp_api_version: "v25.0"`, `scheduler_running: true`, `tracked_jobs_count: 21`, `total_audit_entries: 149`. |
| **4. Gold Settlement OTP Verification via Android SMS Gateway** | **Yes** | `tests/test_otp_service.py` (6/6 passed); `GET /api/ops-agent/status` confirmed `sms_gateway_configured: true`; `otp_audit.json` holds `12` persisted OTP audit records (`5,836 B`). |

---

## 3. API Keys & Live Endpoints Status Table

| Service / Endpoint | Key / Config Status | Live HTTP / Connection Result | Notes |
| :--- | :--- | :--- | :--- |
| **Meta WhatsApp Cloud API (`v25.0`)** (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`) | **Configured** | `whatsapp_configured: true` | Verified via `GET /api/ops-agent/status`. |
| **Lyzr AI Agent** (`LYZR_API_KEY`, `LYZR_AGENT_ID`) | **Configured** | `lyzr_configured: true` | Verified via `GET /api/karigar-voice/rtp-stats` & `/api/ops-agent/status`. |
| **Android SMS Gateway** (`ANDROID_SMS_GATEWAY_URL`, `_USER`, `_PASSWORD`) | **Configured** | `sms_gateway_configured: true` | Verified via `/api/ops-agent/status` & `test_otp_service.py`. |
| **Asterisk ARI & RTP Bridge** (`ASTERISK_ARI_URL`, `_USERNAME`, `_PASSWORD`) | **Configured** | `ari_ws_connected: true` (`HTTP 200`) | WebSocket connected to `voicepulse` app; RTP listening on `0.0.0.0:40000`. |
| **TTS Engine (`TTS_PROVIDER`)** | **Default (`edge`)** | Edge-TTS Pre-warmed | Not explicitly set in `.env`; defaults cleanly to `edge` (`en-IN-NeerjaNeural` + PyAV). |
| **External Embedding APIs** (`OPENAI_API_KEY` / `GEMINI_API_KEY`) | **Missing** | Local Fallback Active | RAG uses deterministic L2-normalized numpy + BM25 hybrid vectors (`6.98 ms`, 0 external calls). |
| **PostgreSQL Database** (`DATABASE_URL`) | **Configured** | **Not Listening** (`5432` refused) | Startup catches `OperationalError` and falls back to JSON files + browser `localStorage`. |
| `GET /api/ops-agent/status` | Active | **HTTP 200** | Returns live Ops Agent capabilities, WhatsApp/SMS flags, and scheduler stats. |
| `GET /api/ops-agent/audit` | Active | **HTTP 200** | Returned `50` entries (`entries` array). |
| `GET /api/karigar-voice/rtp-stats` | Active | **HTTP 200** | Confirmed ARI WebSocket connected and RTP server listening. |
| `GET /api/karigar-voice/rag-memory?karigar_name=Suresh` | Active | **HTTP 200** | Returned `21` indexed calls, `9` matched, `delay_count: 1`, `latency_ms: 6.98`. |
| `GET http://localhost:5173/app/ops-agent` | Active | **HTTP 200** | Vite dev server serving React frontend cleanly. |

---

## 4. Backend Strength & Architecture Evaluation

### Strengths
1. **Clean Domain Isolation:** The **Voice Call Agent** (`/api/karigar-voice/*`) and **Ops Multi-Task Agent** (`/api/ops-agent/*`, `voice_coupling: "none"`) are strictly decoupled; `ops-agent` observes `call_logs.json` read-only via a 2-second async watcher without touching live audio/RTP paths.
2. **Zero-Lag Hybrid Call-Memory RAG:** Pre-call retrieval runs in `~7 ms` using pure local numpy + BM25 + recency decay, injecting `[PRE-CALL MEMORY BRIEF]` into `prewarm_greeting()` and the system prompt *before* pickup (0ms added latency on live turns).
3. **Strong Test Coverage:** **37 / 37** automated tests pass across RAG isolation/ranking, RTP/VAD/TTS voice pipeline, Ops Agent zero-hallucination analysis, and OTP rate-limiting/locking.
4. **Rich Local Persistence for Voice & Ops Telemetry:**
   - `call_logs.json`: `35,806 B` (20 calls)
   - `call_rag_index.json`: `269,854 B` (21 indexed calls)
   - `recordings/*.wav`: `17` files (`8,094,028 B` total)
   - `ops_agent_audit.json`: `89,625 B` (149 entries)
   - `ops_autopilot_state.json`: `10,188 B` (5 keys)
   - `ops_scheduled_jobs.json`: `10,986 B` (4 keys / 21 tracked jobs)
   - `otp_audit.json`: `5,836 B` (12 entries)
   - `karigar_work_records.json`: `771 B` (2 records)

### Current Limitations & Risks
1. **PostgreSQL Not Running (Local Storage Split):** Because PostgreSQL on port `5432` is down, core business entities (**Orders, Karigars, Gold Ledger, Customer Numbers, Settlements, Shop Auth**) live only in browser `localStorage` (`karigarkhata-shop`). Clearing browser cache or switching devices resets business records to sample data.
2. **Single-Node Flat-File JSON Persistence:** All backend logs, RAG vectors, and audit records are stored in local JSON files (`backend/data/*.json`), which works well for single-workshop/hackathon scale but cannot safely scale horizontally across multiple worker processes.
3. **Offline Vector Fallback:** With `OPENAI_API_KEY` and `GEMINI_API_KEY` unconfigured, the RAG dense vector layer relies on local feature-hashed n-gram/token vectors rather than semantic neural embeddings (though BM25 + exact order/item matching compensates well for structured workshop terms).

---

## 5. Errors, Warnings & Recommended Next Steps

### Observed Errors & Warnings
- **Build & Runtime Errors:** **Zero active build errors** (`npm run build` exited `0` in `1.95s`) and **zero failing tests** (`37/37` passed).
- **Expected Startup Log Warning:** `psycopg2.OperationalError: connection to server at "localhost" (127.0.0.1), port 5432 failed: Connection refused` during FastAPI `lifespan` startup (handled gracefully; app boots cleanly on JSON/localStorage).
- **Vite Bundle Size Notice:** `dist/assets/index-CZ6gfNMf.js` is `934.20 kB` (`267.01 kB` gzipped), triggering Vite's >500 kB chunk-size advisory (non-blocking).
- **Pytest Deprecation Warnings (2):** `pytest-asyncio` `asyncio_default_fixture_loop_scope` unset, and Python 3.11 `audioop` deprecation warning in `rtp_bridge.py` (Python 3.13 removal notice).

### Top 3 Prioritized Next Steps for Cloud / Multi-Device Production
1. **Activate PostgreSQL + Business CRUD Sync:** Start PostgreSQL matching `DATABASE_URL`, run `alembic upgrade head`, and add REST endpoints for `karigars`, `orders`, `ledger_entries`, and `settlements` so Zustand syncs with PostgreSQL instead of relying solely on browser `localStorage`.
2. **Migrate JSON Stores to Postgres / `pgvector`:** Move `call_logs.json`, `ops_agent_audit.json`, `otp_audit.json`, and `call_rag_index.json` into PostgreSQL tables (with `pgvector` for RAG embeddings) and move `recordings/*.wav` to S3/GCS object storage.
3. **Frontend Code-Splitting & Neural Embeddings:** Add route-level `React.lazy()` splitting in `src/app/router.tsx` to bring the main JS bundle under 500 kB, and optionally configure `OPENAI_API_KEY` or `GEMINI_API_KEY` for deeper semantic RAG recall.
