<div align="center">
  <img src="public/favicon.svg" width="84" height="84" alt="KarigarKhata — Deep Forest Emerald & Antique Gold" />

  <h1>KarigarKhata</h1>

  <p>
    <strong>Every Gram. One Shared Record. Zero Trust. Zero Amnesia.</strong><br />
    <sub>Voice-First AI Workshop OS · 4-Layer Hybrid Call-Memory RAG · Meta WhatsApp PDF &amp; Auto-Pilot · AES-256-GCM Security Vault</sub>
  </p>

  <p>
    <img src="https://img.shields.io/badge/AI_Memory-4--Layer_Hybrid_RAG_(0ms_Live_Lag)-0F3D2E?style=for-the-badge&labelColor=06140F" alt="4-Layer Hybrid RAG" />
    <img src="https://img.shields.io/badge/Security-AES--256--GCM_Vault_%2B_PBKDF2_%2B_JWT-D4AF37?style=for-the-badge&labelColor=111827" alt="AES-256-GCM Security Vault" />
    <img src="https://img.shields.io/badge/Voice_AI-Asterisk_ARI_%2B_Edge--TTS_%2B_Lyzr-0F3D2E?style=for-the-badge&labelColor=06140F" alt="Asterisk ARI + Edge-TTS + Lyzr" />
    <img src="https://img.shields.io/badge/WhatsApp_Cloud-v25.0_Native_PDF_%26_Auto--Dispatch-14532D?style=for-the-badge" alt="WhatsApp Cloud v25.0" />
    <img src="https://img.shields.io/badge/Tests-44%2F44_Pytest_%2B_0_TS_Errors-D4AF37?style=for-the-badge&labelColor=111827" alt="44/44 Pytest Passing" />
  </p>

  <p>
    <a href="#-flagship-innovations">Flagship Innovations</a> •
    <a href="#-4-layer-hybrid-call-memory-rag">4-Layer RAG</a> •
    <a href="#-zero-trust-security-vault-5-pillars">Security Vault</a> •
    <a href="#-system-architecture">Architecture</a> •
    <a href="#-complete-feature-matrix">All Features</a> •
    <a href="#-api-endpoints-reference">API Reference</a> •
    <a href="#-quick-start--verification">Quick Start</a>
  </p>

  <br />
  <img src="docs/assets/rag-architecture.jpg" alt="KarigarKhata — 4-Layer Hybrid Call-Memory RAG Architecture" width="100%" />
  <br />
  <sub><em>KarigarKhata 4-Layer Hybrid Call-Memory RAG Pipeline — 0ms live-turn latency, strict Karigar isolation, and automatic post-call re-indexing.</em></sub>
</div>

---

## Why KarigarKhata?

Across India's jewellery manufacturing ecosystem, gold is issued by weight to independent **karigars** (artisans), crafted into ornaments, and settled at month-end — yet most workshops still rely on one-sided paper notebooks and endless phone calls.

| Real-World Workshop Pain | Traditional Workflow | **KarigarKhata Engineering Solution** |
| :--- | :--- | :--- |
| **Gold weight & wastage disputes** | Manual notebook entries, informal loss limits | **Milligram-precision (`0.000 g`) SHA-256 hash-chained ledger** + deterministic wastage rule (`given × wastage%`) |
| **Voice AI with amnesia** | AI repeats *"How is the work going?"* or stalls mid-call querying DBs | **4-Layer Hybrid Call-Memory RAG** injects a grounded 3-line `[PRE-CALL MEMORY BRIEF]` into `prewarm_greeting()` **before pickup (`0 ms` live lag)** |
| **Manual customer follow-ups** | Owner calls karigar, then manually texts customer | **2-second autonomous call watcher** analyzes spoken facts (zero hallucination) & dispatches **WhatsApp Cloud API (`v25.0`)** updates automatically |
| **Stale Order cards** | Staff manually type stage & dates after every call | **Auto-Sync Order Progress** updates Order cards with live AI pills (`Polishing · 85%`) and `Delay xN` badges |
| **Settlement & OTP trust gaps** | Verbal approvals, unencrypted local files | **Android SMS Gateway 6-digit OTP** + **1-Tap Verified PDF Bill** uploaded natively to WhatsApp + **AES-256-GCM encrypted SQLite & media vault** |

---

## 🚀 Flagship Innovations

### 1. 4-Layer Hybrid Call-Memory RAG Engine (`0 ms` Live-Turn Latency)
Built from scratch in [`app/services/rag/call_memory_rag.py`](Voice-call-ai%20Agent%20copy/backend/app/services/rag/call_memory_rag.py) with **zero external vector-DB servers**:

- **Layer 1 — STT Noise Filter & Dual-Granularity Storage (`call_rag_index.json`):** Strips raw speech-to-text filler turns (*"Hello. Hello. Huh?"*) and stores deduplicated **Call-Level Structured Memory Cards** (`order_id`, `item`, `weight_grams`, `work_stage`, `completion_pct`, `promised_deadline`, `delay_mentioned`, `audio_url`, `summary`) alongside **2–3 Turn Sliding-Window Chunks** with L2-normalized vectors.
- **Layer 2 — Hybrid Retrieval & Strict Metadata Isolation:** Filters strictly by `karigar_phone` (last 10 digits) or `karigar_name` (**zero cross-Karigar leakage**) and ranks using:
  ```text
  Hybrid Score = 0.55 × Dense Cosine + 0.25 × BM25 + 0.20 × Recency Decay (+ exact order_id boost)
  ```
- **Layer 3 — Temporal Progression & Gap Detection:** Sorts retrieved calls chronologically (`oldest → newest`) to count pushed deadlines (`delay_count`) and detect missing facts (`unresolved_questions`, e.g., missing completion `%` or ready date).
- **Layer 4 — Zero-Lag Pre-Call Injection & Auto-Backfill:** Runs in `~2–7 ms` during `POST /api/karigar-voice/local-call` **before** `prewarm_greeting()` so the opening greeting in English, Hindi, Telugu, Bengali, or Tamil naturally references the last commitment with **0 ms** overhead during live conversation turns.

### 2. Real-Time Multilingual Voice AI Call Agent
- **Telephony & Audio:** Asterisk ARI WebSocket (`voicepulse`) + local RTP bridge (`0.0.0.0:40000`) with echo protection and barge-in control.
- **Speech Pipeline:** **Faster-Whisper** STT + **Lyzr AI** coordinator brain (`detect_coordinator_stage`) + **Edge-TTS** (`en-IN-NeerjaNeural` + PyAV) with **Piper** offline fallback.
- **Pin-to-Pin Call Flow:** `0 ms` pre-warmed native greeting → real-time turn loop → automatic `[END_CALL]` ARI hangup → `.wav.enc` AES-256-GCM encrypted recording saved to disk.

### 3. Autonomous Ops Agent, Auto-Synced Order Cards & Morning Briefing
- **2-Second Call-to-WhatsApp Auto-Dispatcher (`autonomous_loop.py`):** Polls `call_logs.json` every 2s, extracts strictly grounded spoken facts (`call_analyzer.py`), detects wedding buffer risks, and dispatches WhatsApp/SMS customer updates via **Meta WhatsApp Cloud API (`v25.0`)**.
- **Auto-Sync AI Progress to Order Cards (`GET /api/ops-agent/order-progress`):** Frontend `syncOrderProgressFromAI()` automatically hydrates `DeadlinesPage` and `HomePage` with live AI stage/completion badges and `Delay xN` alerts.
- **Owner Morning AI Briefing (`morning_briefing.py`):** Scheduled daily at **09:00 AM IST** (plus 1-tap **"Send Morning Briefing"** demo button on `HomePage`), summarizing due/overdue orders, wedding risks, and RAG `delay_count >= 2` alerts on WhatsApp.

### 4. 1-Tap Verified PDF Gold Settlement Statement on WhatsApp
- **SMS OTP Proof (`otp_service.py`):** Sends real 6-digit salted SHA-256 OTPs via **Android SMS Gateway** with 30s resend cooldown, 300s expiry, and 3-attempt lockout.
- **Native PDF Document Attachment (`settlement_pdf.py` + `whatsapp_client.py`):** Generates a clean itemized `.pdf` statement, encrypts it at rest (`.pdf.enc`), decrypts in-memory to upload to Meta's `/media` endpoint, and delivers the **actual downloadable PDF document** (`type: "document"`) directly inside WhatsApp — working from `localhost` with zero public URL required.

---

## 🔐 Zero-Trust Security Vault (5 Pillars)

| Pillar | Backend & Frontend Modules | Protection Implemented |
| :--- | :--- | :--- |
| **1. AES-256-GCM at Rest** | `vault_crypto.py`, `rtp_bridge.py`, `settlement_pdf.py`, `call_history_store.py`, `call_memory_rag.py`, `otp_service.py` | Encrypts `.wav` recordings (`.wav.enc`), `.pdf` bills (`.pdf.enc`), JSON stores (`call_logs.json`, `call_rag_index.json`, `otp_audit.json`), and SQLite fields using `VAULT_MASTER_KEY` or auto-generated `backend/data/.vault_master.key` (`chmod 0600`). |
| **2. Owner Vault PIN & 12h JWT** | `security_guard.py`, `auth.py`, `authStore.ts`, `VaultLockModal.tsx` | Salted `PBKDF2-HMAC-SHA256` (310,000 iterations) Owner PIN (`owner_auth.json`, default `2610`, 5-attempt/5-min `429` lockout) issuing `HS256` JWTs; `installAuthFetchInterceptor()` enforces Bearer auth on every `/api/*` request. |
| **3. 5-Min Signed Media URLs** | `signed_urls.py`, `routes/security.py`, `KarigarVoiceCallPanel.tsx`, `AccountsPage.tsx` | `GET /api/security/signed-url` issues 300s `HMAC-SHA256` URLs with strict path-traversal rejection (`400`); `GET /api/security/media/{type}/{file}` verifies signature/expiry (`403`) and streams decrypted bytes in-memory (`Cache-Control: no-store`). |
| **4. Encrypted SQLite Vault DB** | `vault_db.py`, `routes/vault.py`, `store.ts`, `SettingsScreen.tsx` | Replaces volatile `localStorage`-only persistence with `backend/data/karigarkhata_vault.db` (AES-256 encrypted columns for phones, ledger grams & notes) + 1-click `.kkvault` encrypted export (`drive.file` scope) in Settings. |
| **5. Rate Limits, CORS & PII Masking** | `rate_limit.py`, `logging.py`, `main.py`, `.gitignore` | Sliding-window per-IP rate limits (`/api/otp/*` 5/min, `/local-call` 10/min, `/api/ops-agent/*` 30/min), restricted CORS origins, automatic phone/Bearer JWT masking in logs, and hardened `.gitignore`. |

---

## 🏗 System Architecture

```mermaid
flowchart LR
    subgraph CLIENT["React 19 + Vite 8 Workspace (port 5173)"]
        LOCK["VaultLockModal & authFetch"]
        UI["Home · Handover · Deadlines · Karigars · Settlement · Ops Agent"]
        ZUSTAND["Zustand Store + SHA-256 Hash Chain"]
    end

    subgraph BACKEND["FastAPI Zero-Trust Backend (port 8000)"]
        RL["Sliding-Window Rate Limiter + CORS + PII Masking"]
        AUTH["PBKDF2 PIN + 12h HS256 JWT Guard"]
        VOICE["Voice AI (Asterisk ARI · RTP 40000 · Faster-Whisper · Edge-TTS · Lyzr)"]
        RAG["4-Layer Hybrid RAG (call_rag_index.json)"]
        OPS["KarigarOps (2s Watcher · Morning Briefing · PDF Builder)"]
        MEDIA["5-Min HMAC Signed Media Streamer"]
        DB["Encrypted SQLite (karigarkhata_vault.db)"]
    end

    LOCK -->|"POST /api/auth/login"| AUTH
    UI -->|"Bearer JWT"| RL --> AUTH
    AUTH --> VOICE & RAG & OPS & MEDIA & DB
    VOICE -->|".wav.enc + Auto-Index"| RAG
    OPS -->|"PDF Upload (/media)"| WA["Meta WhatsApp Cloud API v25.0"]
    OPS -->|"6-Digit OTP"| SMS["Android SMS Gateway"]
    ZUSTAND <-->|"Encrypted Sync"| DB
```

---

## 📋 Complete Feature Matrix

| Category | Screens / Modules | Key Capabilities |
| :--- | :--- | :--- |
| **Home & Navigation** | `HomePage.tsx`, `Layout.tsx`, `router.tsx` | Unified **Forest-Green** theme (`bg-primary`), hidden-by-default slide-out drawer, compact 2×2 Core Operations grid, 1-tap **Send Morning Briefing**, route-level `React.lazy()` code splitting |
| **Onboarding & Auth** | `LandingPage`, `SignUpPage`, `SignInPage`, `SetupWizard`, `VaultLockModal` | 36 Indian States/UTs + 4,262 cities lazy-loaded, simulated scale & thumb setup, Owner Vault PIN unlock (`2610`) |
| **Gold Handover** | `HandoverHome`, `GiveGold`, `ReceivePiece`, `flow2-gold-out`, `flow4-receive` | Animated scale (`LiveScalePanel`), thumb confirmation, deterministic wastage check (`checkReturn`), SHA-256 hash-chained `LedgerEntry[]` |
| **Orders & AI Sync** | `DeadlinesPage`, `flow3-orders` | Wedding risk buffer detection (`isAtRisk`), live AI progress pills (`work_stage · %`), `Delay xN` badges, customer WhatsApp previews |
| **Karigar Profiles** | `PeoplePage`, `KarigarProfile`, `KarigarAutoPilotPanel`, `KarigarVoiceCallPanel` | Per-Karigar **Auto-Pilot** (pre-locked call-to-WhatsApp analysis), **Call History** with `Decrypt & Play Audio` signed streaming, 8-language support |
| **Gold Settlement** | `AccountsPage`, `SettlementDetailPage`, `OtpVerificationModal` | Dedicated settlement detail & `MonthBill`, Android SMS OTP verification, **1-Tap Download PDF & Send on WhatsApp** |
| **Super Admin & Settings** | `OpsAgentPage`, `OwnerProfilePage`, `SettingsScreen` | Multi-Task Ops Agent console, 149-entry audit trail, Dark/Light toggle, 8-language selector, PIN changer & `.kkvault` Google Drive backup export |

---

## 🔌 API Endpoints Reference

| Domain | Endpoints | Auth |
| :--- | :--- | :--- |
| **Vault Auth** | `GET /api/auth/status`, `POST /api/auth/login`, `POST /api/auth/change-pin` | Public (`status`/`login`), JWT (`change-pin`) |
| **Voice & RAG** | `POST /api/karigar-voice/local-call`, `GET /api/karigar-voice/rtp-stats`, `GET/POST /api/karigar-voice/call-logs`, `GET /api/karigar-voice/rag-memory`, `POST /api/karigar-voice/rag-reindex` | `Bearer JWT` |
| **Ops Agent & PDF** | `GET /api/ops-agent/status`, `GET /api/ops-agent/audit`, `GET /api/ops-agent/order-progress`, `POST /api/ops-agent/morning-briefing/send`, `POST /api/ops-agent/settlement/statement`, `GET /api/ops-agent/settlement/statement/{filename}`, `POST /api/ops-agent/autopilot/*` | `Bearer JWT` |
| **SMS OTP** | `GET /api/otp/status`, `POST /api/otp/send`, `POST /api/otp/verify`, `GET /api/otp/audit` | `Bearer JWT` |
| **Encrypted Vault** | `GET /api/vault/state`, `PUT /api/vault/state`, `POST /api/vault/backup-bundle` | `Bearer JWT` |
| **Signed Media** | `GET /api/security/signed-url`, `GET /api/security/media/{resource_type}/{filename}` | `Bearer JWT` (`signed-url`), `HMAC-SHA256` (`media`) |

---

## ⚡ Quick Start & Verification

### 1. Start Development Servers

```bash
# Frontend (http://localhost:5173)
npm install
npm run dev -- --host 0.0.0.0 --port 5173

# Backend (http://127.0.0.1:8000)
cd "Voice-call-ai Agent copy/backend"
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

> **Default Owner Vault PIN on first boot:** `2610` (change anytime in **Settings & Language → Security Vault**).

### 2. Run Full Verification Suites

```bash
# Backend: 44/44 Tests (Security Vault, New Features, 4-Layer RAG, Voice Pipeline, Ops Agent, SMS OTP)
cd "Voice-call-ai Agent copy/backend"
.venv/bin/pytest \
  tests/test_security_vault.py \
  tests/test_new_features.py \
  tests/test_call_rag.py \
  tests/test_voice_pipeline.py \
  tests/test_ops_agent.py \
  tests/test_otp_service.py \
  -v --noconftest

# Frontend: Strict TypeScript + Production Vite Build
npx tsc --noEmit && npm run build
```

---

## 📂 Key Project Structure

```text
karigarkatha/
├── docs/assets/rag-architecture.jpg          # 16:9 4-Layer Hybrid RAG architecture diagram
├── DEEP_ERROR_AUDIT_REPORT.md                # Forensic SRE code & runtime audit
├── PROJECT_HEALTH_REPORT.md                  # Full-stack health scorecard
├── src/                                      # React 19 + TypeScript + Vite 8 workspace
│   ├── accounts/                             # AccountsPage & SettlementDetailPage
│   ├── app/                                  # AppShell, router (lazy-split), paths
│   ├── components/                           # VaultLockModal, KarigarVoiceCallPanel, OtpVerificationModal, Layout
│   ├── data/                                 # store.ts (Vault sync), authStore.ts (JWT), callHistory.ts, selectors.ts
│   ├── deadlines/                            # DeadlinesPage (live AI progress + Delay xN badges)
│   ├── features/                             # flows 1-6, ops-agent, owner, settings (Vault & Drive backup), voice
│   ├── handover/ & home/ & people/           # Gold handover, HomePage (Morning Briefing), KarigarProfile (Auto-Pilot)
│   └── services/                             # opsAgentApi.ts, otpApi.ts
└── Voice-call-ai Agent copy/backend/
    ├── requirements.txt                      # FastAPI, Cryptography, PyJWT, Edge-TTS, PyAV, Faster-Whisper, NumPy
    ├── app/
    │   ├── api/routes/                       # auth, karigar_voice, ops_agent, otp, security, vault
    │   ├── core/                             # security_guard (PBKDF2/JWT), rate_limit, logging (PII masking)
    │   ├── integrations/telephony/           # asterisk_ari_listener, rtp_bridge (.wav.enc)
    │   └── services/
    │       ├── rag/call_memory_rag.py        # 4-Layer Hybrid Call-Memory RAG Engine
    │       ├── security/                     # vault_crypto.py, signed_urls.py, vault_db.py
    │       ├── ops_agent/                    # autonomous_loop, morning_briefing, settlement_pdf, whatsapp_client
    │       ├── otp/                          # otp_service, sms_gateway (Android SMS)
    │       └── speech/                       # lyzr_voice_pipeline, call_history_store
    └── tests/                                # 44 passing unit & integration tests
```

---

## 👥 Authors & Repository

- **Authors:** **Nandini Reddy** & **ArunSudhaveni**
- **Repository:** [`nandinireddy-02/karigarkatha`](https://github.com/nandinireddy-02/karigarkatha)
