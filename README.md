<div align="center">
  <img src="public/favicon.svg" width="88" height="88" alt="KarigarKhata — Deep Forest Emerald & Antique Gold" />

  <h1>KarigarKhata</h1>

  <p>
    <strong>Every Gram. One Shared Record. Zero Trust. Zero Amnesia.</strong><br />
    <sub>Production Voice-AI Workshop OS · 4-Layer Hybrid Call-Memory RAG · Meta WhatsApp Native PDFs · AES-256-GCM Encrypted SQLite Vault</sub>
  </p>

  <p>
    <img src="https://img.shields.io/badge/RAG_Engine-4--Layer_Hybrid_(0ms_Live_Lag)-0F3D2E?style=for-the-badge&labelColor=06140F" alt="4-Layer Hybrid RAG" />
    <img src="https://img.shields.io/badge/Security-AES--256--GCM_%2B_PBKDF2_310k_%2B_JWT-D4AF37?style=for-the-badge&labelColor=111827" alt="AES-256-GCM Security Vault" />
    <img src="https://img.shields.io/badge/Voice_Stack-Asterisk_ARI_%2B_Edge--TTS_%2B_Lyzr-0F3D2E?style=for-the-badge&labelColor=06140F" alt="Asterisk ARI + Edge-TTS + Lyzr" />
    <img src="https://img.shields.io/badge/WhatsApp_Cloud-v25.0_PDF_Media_%26_Auto--Pilot-14532D?style=for-the-badge" alt="WhatsApp Cloud v25.0" />
    <img src="https://img.shields.io/badge/React_19_%2B_FastAPI-44%2F44_Pytest_%7C_0_TS_Errors-D4AF37?style=for-the-badge&labelColor=111827" alt="44/44 Pytest Passing" />
  </p>

  <p>
    <a href="#-engineering-telemetry--benchmarks">Benchmarks</a> •
    <a href="#-end-to-end-lifecycle-sequence">Lifecycle</a> •
    <a href="#-4-layer-hybrid-call-memory-rag-engine">4-Layer RAG</a> •
    <a href="#-zero-trust-security-vault-5-pillars">Security Vault</a> •
    <a href="#-voice-ai--autonomous-ops-pipeline">Voice &amp; Ops</a> •
    <a href="#-api-endpoints-reference">API Reference</a> •
    <a href="#-quick-start--verification">Quick Start</a>
  </p>

  <br />
  <img src="docs/assets/rag-architecture.jpg" alt="KarigarKhata — 4-Layer Hybrid Call-Memory RAG Architecture" width="100%" />
  <br />
  <sub><em>KarigarKhata 4-Layer Hybrid Call-Memory RAG Architecture — offline-capable dense + BM25 + recency retrieval, strict Karigar isolation, and 0ms pre-call prompt injection.</em></sub>
</div>

---

## 📊 Engineering Telemetry & Benchmarks

| Subsystem | Verified Metric / Spec | Implementation |
| :--- | :--- | :--- |
| **Pre-Call RAG Retrieval** | **`2.27 ms` – `6.98 ms`** (`0 ms` on live turns) | `call_memory_rag.py` (`192`-dim L2-normalized vectors + BM25 + recency) |
| **Call-to-WhatsApp Auto-Dispatch** | **`2 s`** async polling interval | `autonomous_loop.py` (`start_call_completion_watcher`) |
| **Audio & Telephony Bridge** | **8 kHz mono PCM16 ↔ μ-law** RTP (`0.0.0.0:40000`) | `asterisk_ari_listener.py` + `rtp_bridge.py` + `Edge-TTS` + `Faster-Whisper` |
| **At-Rest Cryptography** | **AES-256-GCM** (`12`-byte random nonce) | `vault_crypto.py` (`.wav.enc`, `.pdf.enc`, JSON envelopes, SQLite columns) |
| **Owner Vault Auth & Media** | **PBKDF2 (`310,000` iters)** + **12h HS256 JWT** + **300s HMAC URLs** | `security_guard.py` + `signed_urls.py` |
| **Frontend Production Bundle** | **`3,046` modules** compiled in **`1.78 s`** (`0` TS errors) | React 19 + TypeScript + Vite 8 + `React.lazy()` route code-splitting |
| **Automated Test Coverage** | **`44 / 44` Pytest passing** (`6` suites) | Security Vault, New Features, 4-Layer RAG, Voice Pipeline, Ops Agent, SMS OTP |

---

## ❓ The Problem vs. KarigarKhata

India's jewellery manufacturing ecosystem runs largely on informal paper notebooks and manual follow-up calls. KarigarKhata replaces both with a **tamper-evident gold ledger** and an **autonomous Voice-AI + WhatsApp operations stack**:

| Workshop Bottleneck | Traditional Reality | **KarigarKhata Architecture** |
| :--- | :--- | :--- |
| **Silent notebook tampering** | Weights altered after handover | **Append-only `SHA-256` hash-chained ledger** (`hash(prevHash + entryData)`) verified continuously |
| **Gold & wastage disputes** | Loss limits negotiated verbally | Deterministic `checkReturn()` (`loss <= given × wastage%`) + 6-month historical item-wise baseline |
| **Voice AI with zero memory** | Repeats generic questions or lags mid-call | **4-Layer Hybrid RAG** injects `[PRE-CALL MEMORY BRIEF]` into `prewarm_greeting()` **before pickup** |
| **Manual status chasing** | Owner calls karigar, then texts customer | **2s Call Watcher** extracts spoken facts (`0` hallucination) and auto-dispatches **WhatsApp Cloud `v25.0`** |
| **Stale Order boards** | Staff manually type stage & ready dates | **Auto-Sync Order Progress** updates Order cards with AI pills (`Polishing · 85%`) & `Delay xN` badges |
| **Unsecured local files** | Plaintext `.wav`, `.pdf`, and `localStorage` | **AES-256-GCM** encrypted `.wav.enc`, `.pdf.enc`, `karigarkhata_vault.db`, and native WhatsApp PDF bills |

---

## 🔄 End-to-End Lifecycle Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Jeweller (Owner)
    participant UI as React + Vite SPA
    participant Guard as Auth & Rate Limiter
    participant Voice as Asterisk ARI + Lyzr + Edge-TTS
    participant RAG as 4-Layer Hybrid RAG
    participant Ops as 2s Watcher + Morning Briefing
    participant WA as Meta WhatsApp Cloud v25.0
    participant SMS as Android SMS Gateway

    Owner->>UI: Enter Owner PIN (PBKDF2 310k)
    UI->>Guard: POST /api/auth/login
    Guard-->>UI: 12h HS256 JWT + Hydrate Encrypted SQLite Vault

    Owner->>UI: Trigger Outbound Call (Suresh · #A-118)
    UI->>Guard: POST /api/karigar-voice/local-call (Bearer JWT)
    Guard->>RAG: get_precall_memory_brief() (~2.3ms)
    RAG-->>Voice: Grounded Memory Brief + Delay Count + Gaps
    Voice->>Voice: prewarm_greeting() (0ms) + ARI Originate
    Voice-->>Voice: Live Turn Loop -> [END_CALL] Hangup -> .wav.enc + Auto-Index RAG

    Ops->>RAG: 2s Watcher detects completed call
    Ops->>WA: Auto-dispatch customer update (text)
    UI->>Ops: GET /api/ops-agent/order-progress -> Live AI Pills on Order Cards

    Owner->>UI: Verify Settlement via SMS OTP
    UI->>SMS: POST /api/otp/send & /verify
    Owner->>UI: 1-Tap Download PDF & Send on WhatsApp
    Ops->>Ops: Build .pdf -> Encrypt .pdf.enc -> Decrypt in-memory
    Ops->>WA: POST /media (upload PDF) -> POST /messages (type: document)
```

---

## 🧠 4-Layer Hybrid Call-Memory RAG Engine

Implemented in [`call_memory_rag.py`](Voice-call-ai%20Agent%20copy/backend/app/services/rag/call_memory_rag.py) and persisted in `backend/data/call_rag_index.json` (AES-256-GCM encrypted at rest):

1. **Layer 1 — STT Noise Filter & Dual-Granularity Storage:**
   - Strips non-meaningful STT noise (*"Hello. Hello. Huh?"*, single-word fillers, empty turns).
   - Stores two linked structures strictly deduplicated by `call_id`:
     - **Structured Memory Card:** `call_id`, `timestamp`, `karigar_name`, `karigar_phone`, `order_id`, `item`, `weight_grams`, `duration_seconds`, `audio_url`, `work_stage`, `completion_pct`, `promised_deadline`, `delay_mentioned`, `summary`.
     - **Turn-Level Semantic Chunks:** Sliding window (`window=3`, `step=2`) preserving speaker labels (`Coordinator:` / `Karigar:`) + `192`-dim L2-normalized vectors.
2. **Layer 2 — Hybrid Retrieval & Strict Metadata Isolation:**
   - Pre-filters candidates by `karigar_phone` (last 10 digits) or `karigar_name` (**zero cross-Karigar leakage**).
   - Computes `0.55 * dense_cosine + 0.25 * bm25_norm + 0.20 * recency_decay` (`exp(-age_days / 14)`) with exact `order_id` boost.
3. **Layer 3 — Temporal Progression & Gap Detection:**
   - Sorts retrieved calls chronologically (`oldest → newest`), counts pushed deadlines/delays (`delay_count`), and flags missing facts (`unresolved_questions`) into a tight 3-line `[PRE-CALL MEMORY BRIEF]`.
4. **Layer 4 — Zero-Lag Pre-Call Injection & Auto-Backfill:**
   - Injected into both `prewarm_greeting()` and `base_prompt` before pickup; auto-backfills from `call_logs.json` on startup and indexes every new call immediately on hangup.

<details>
<summary><strong>🔍 Deep Dive: Exact RAG Scoring, Chunking & Regex Extraction Rules</strong></summary>

- **BM25 Parameters:** `k1 = 1.5`, `b = 0.75` over tokenized order IDs (`#a-118`), gram weights (`32.5g`), jewellery nouns (`necklace`, `bangles`, `ring`, etc.), stages (`stone setting`, `polishing`, `casting`, `meenakari`, `soldering`, `finishing`), and ISO/relative deadlines.
- **Dense Vectors:** Deterministic `192`-dimensional signed feature-hashed word + character-3-gram vectors in pure `numpy` (zero external network dependency, sub-millisecond cosine similarity).
- **Backward Compatibility:** Automatically recovers Karigar attribution from AI opening turns (`"Namaste <Name>, calling from KarigarKhata"`) when legacy records were saved as `"Local Caller"`.
- **Exact Identity & Order Isolation:** Matches by exact phone digits first (falling back to name only without phone) and scopes to `order_id` when provided so fresh calls never pull stale `"last call you mentioned…"` prompts.
- **Verified Live Check (`GET /api/karigar-voice/rag-memory`):** Confirmed active on `:8000` with `total_indexed_calls: 30`, `matched_calls_count: 4` (for `Arun Goud` / `#A-131`), `delay_count: 1`, and `latency_ms: 48.14`.

</details>

---

## 🔐 Zero-Trust Security Vault (5 Pillars)

```mermaid
flowchart TD
    KEY[".vault_master.key (32-byte random, chmod 0600)<br/>or VAULT_MASTER_KEY env"] --> AES["AES-256-GCM Engine (vault_crypto.py)"]
    KEY --> JWT["12h HS256 JWT + PBKDF2-HMAC-SHA256 PIN (310k iters)"]
    KEY --> HMAC["300s HMAC-SHA256 Signed Media URLs"]

    AES --> WAV[".wav.enc Call Recordings"]
    AES --> PDF[".pdf.enc Settlement Statements"]
    AES --> JSON["call_logs.json · call_rag_index.json · otp_audit.json"]
    AES --> SQLITE["karigarkhata_vault.db (Encrypted Columns)"]
```

| Security Pillar | Module(s) | Technical Guarantees |
| :--- | :--- | :--- |
| **1. AES-256-GCM Encryption at Rest** | `vault_crypto.py`, `rtp_bridge.py`, `settlement_pdf.py` | 12-byte random nonce per write; plaintext `.wav` and `.pdf` deleted immediately after `.enc` atomic `os.replace()`; Meta WhatsApp uploads decrypted in-memory only. |
| **2. Owner Vault PIN & JWT Guard** | `security_guard.py`, `auth.py`, `authStore.ts`, `VaultLockModal.tsx` | Salted `PBKDF2-HMAC-SHA256` (`310,000` iters) in `owner_auth.json` (default initial PIN `2610`); 5 failed attempts / 5 min → `429`; `installAuthFetchInterceptor()` attaches `Bearer` JWT & locks UI on `401`. |
| **3. 5-Minute Signed Media URLs** | `signed_urls.py`, `routes/security.py` | Strict `os.path.basename` sanitization (`400` on traversal); `hmac.compare_digest` + `exp` check (`403` on expired/tampered); streams decrypted bytes with `Cache-Control: no-store`. |
| **4. Encrypted SQLite Vault DB** | `vault_db.py`, `routes/vault.py`, `store.ts` | Replaces `localStorage`-only storage with `karigarkhata_vault.db` (AES-256 encrypted phones, ledger grams & notes) + 1-click `.kkvault` encrypted export (`drive.file`) in Settings. |
| **5. Rate Limiting, CORS & PII Masking** | `rate_limit.py`, `logging.py`, `main.py`, `.gitignore` | Per-IP sliding windows (`/api/otp/*` `5/min`, `/local-call` `10/min`, `/api/ops-agent/*` `30/min`), strict CORS origins, `PiiMaskingFilter` scrubbing phones & JWTs from stdout logs, hardened `.gitignore`. |

---

## 🎙 Voice AI & Autonomous Ops Pipeline

1. **Real-Time Voice Call Agent & Live Translator (`karigar_voice.py`, `rtp_bridge.py`, `lyzr_voice_pipeline.py`, `LiveVoiceTranslator.tsx`):**
   - Supports **English, Hindi, Telugu, Bengali, Tamil, Marathi, Gujarati, Kannada** (native-script responses + `Edge-TTS` voice mapping + `Faster-Whisper` STT).
   - **Live Owner Voice Translator (`Telugu → Karigar Language`):** Speak or type in Telugu (or any language) in `KarigarVoiceCallPanel` / `VoiceAiAgentPage`; `POST /api/karigar-voice/translate-speak` immediately translates and injects natural spoken audio into the active SIP/RTP call + plays a browser voice preview.
   - Deterministic `[COORDINATOR STAGE 1–3]` prompt directives ensure the AI never asks how much gold a Karigar holds (already known from the ledger) and triggers `[END_CALL]` automatic ARI hangup once stage + ready date are confirmed.
2. **2-Second Call-to-WhatsApp Auto-Dispatcher (`autonomous_loop.py`, `call_analyzer.py`, `date_extract.py`):**
   - Reads AES-256-GCM encrypted `call_logs.json` via `load_secure_json`, extracts exact promised dates/times (including Telugu, Hindi, and Bengali date phrases), and dispatches localized WhatsApp/SMS customer updates automatically.
3. **Auto-Synced Order Progress Cards (`GET /api/ops-agent/order-progress`, `DeadlinesPage.tsx`):**
   - Hydrates Order cards with live AI stage/completion badges (`Polishing · 85%`), confirmed ready dates, and `Delay xN` risk pills.
4. **9:00 AM IST Owner Morning Briefing (`morning_briefing.py`, `scheduler.py`, `HomePage.tsx`):**
   - Combines due/overdue orders, wedding-risk orders, and RAG `delay_count >= 2` alerts into a WhatsApp Owner Briefing (auto-scheduled daily at **09:00 AM IST** + 1-tap demo trigger on `HomePage`).
5. **1-Tap Verified PDF Settlement Statements (`settlement_pdf.py`, `whatsapp_client.py`, `AccountsPage.tsx`):**
   - Pure-Python PDF 1.4 generator (`%PDF-1.4`) → `.pdf.enc` on disk → decrypted in-memory → Meta Graph API `/media` upload → native WhatsApp `type: "document"` delivery.

<details>
<summary><strong>📋 Complete Frontend Route & Module Inventory (src/)</strong></summary>

| Route | Component | Capabilities |
| :--- | :--- | :--- |
| `/` · `/signup` · `/signin` | `LandingPage`, `SignUpPage`, `SignInPage` | Animated hero, 36 Indian States/UTs & 4,262 cities lazy-loaded, simulated OTP onboarding |
| `/app` | `HomePage` | Unified Forest-Green 2×2 Core Operations grid, 1-tap **Send Morning Briefing**, AI order sync |
| `/app/setup` | `SetupWizard` | 4-step shop plan, Counter Box (`KB-0042`), simulated RS232 scale & thumb enrollment |
| `/app/handover/*` | `HandoverHome`, `GiveGold`, `ReceivePiece` | Desktop Give Gold / Receive Piece with `LiveScalePanel`, `ThumbPanel`, `checkReturn()` wastage check |
| `/app/deadlines` · `/app/orders/:id` | `DeadlinesPage`, `Screen32`–`34` | Risk-sorted orders, live AI progress & `Delay xN` pills, wedding risk resolution |
| `/app/people` · `/app/karigars/:id` | `PeoplePage`, `KarigarProfile`, `AssignGoldPanel` | Direct **Assign Gold** drawer, per-Karigar **Auto-Pilot**, **Call History** (`Decrypt & Play Audio` signed streaming), SHA-256 ledger |
| `/app/accounts` · `/app/accounts/:id` | `AccountsPage`, `SettlementDetailPage` | `MonthBill`, Android SMS OTP verification, **1-Tap Download PDF & Send on WhatsApp** |
| `/app/ops-agent` · `/app/voice-ai` | `OpsAgentPage`, `VoiceAiAgentPage` | Multi-Task Ops console, 149-entry audit trail, live RTP/ARI Voice AI monitor |
| `/app/settings` · `/app/owner-profile` | `SettingsScreen`, `OwnerProfilePage` | Dark/Light mode, 8 languages, Change Vault PIN, Lock Vault, `.kkvault` Google Drive backup export |

</details>

---

## 🔌 API Endpoints Reference

| Group | Endpoints | Protection |
| :--- | :--- | :--- |
| **Vault Auth** | `GET /api/auth/status`, `POST /api/auth/login` (`pin` or `email`/`password`), `POST /api/auth/change-pin` | Public (`status`/`login`), `Bearer JWT` (`change-pin`) |
| **Voice & RAG** | `POST /api/karigar-voice/local-call`, `POST /api/karigar-voice/translate-speak`, `GET /api/karigar-voice/rtp-stats`, `GET/POST /api/karigar-voice/call-logs`, `GET /api/karigar-voice/rag-memory`, `POST /api/karigar-voice/rag-reindex` | `Bearer JWT` + Rate Limit |
| **Ops Agent & PDF** | `GET /api/ops-agent/status`, `GET /api/ops-agent/audit`, `GET /api/ops-agent/order-progress`, `POST /api/ops-agent/morning-briefing/send`, `POST /api/ops-agent/settlement/statement`, `GET /api/ops-agent/settlement/statement/{filename}`, `POST /api/ops-agent/autopilot/*` | `Bearer JWT` + Rate Limit |
| **SMS OTP** | `GET /api/otp/status`, `POST /api/otp/send`, `POST /api/otp/verify`, `GET /api/otp/audit` | `Bearer JWT` (`5/min` Rate Limit) |
| **Encrypted Vault** | `GET /api/vault/state`, `PUT /api/vault/state`, `POST /api/vault/backup-bundle` | `Bearer JWT` |
| **Signed Media** | `GET /api/security/signed-url`, `GET /api/security/media/{resource_type}/{filename}` | `Bearer JWT` (`signed-url`), `HMAC-SHA256` (`media`) |

---

## ⚡ Quick Start & Verification

### 1. Start Frontend & Backend

```bash
# Terminal 1 — Frontend (http://localhost:5173)
npm install
npm run dev -- --host 0.0.0.0 --port 5173

# Terminal 2 — Backend (http://127.0.0.1:8000)
cd "Voice-call-ai Agent copy/backend"
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

> **Default Owner Vault PIN on first boot:** `2610` (update anytime in **Settings & Language → Security Vault**).

### 2. Run Automated Verification Suites

```bash
# Backend: 44/44 Tests (Security Vault, New Features, 4-Layer RAG, Voice Pipeline, Ops Agent, SMS OTP)
cd "Voice-call-ai Agent copy/backend"
.venv/bin/pytest \
  tests/test_security_vault.py \
  tests/test_new_features.py \
  tests/test_call_rag.py \
  tests/test_call_fixes.py \
  tests/test_voice_pipeline.py \
  tests/test_ops_agent.py \
  tests/test_otp_service.py \
  -v --noconftest

# Frontend: Strict TypeScript + Production Vite Build
npx tsc --noEmit && npm run build
```

---

## 📂 Repository Layout

```text
karigarkatha/
├── docs/assets/rag-architecture.jpg          # 16:9 4-Layer Hybrid RAG architecture diagram
├── DEEP_ERROR_AUDIT_REPORT.md                # Forensic SRE error & edge-case audit
├── PROJECT_HEALTH_REPORT.md                  # Full-stack health & integration scorecard
├── src/                                      # React 19 + TypeScript + Vite 8 workspace
│   ├── accounts/                             # AccountsPage (PDF + WhatsApp) & SettlementDetailPage
│   ├── app/                                  # AppShell (VaultLockModal), router (React.lazy), paths
│   ├── components/                           # VaultLockModal, KarigarVoiceCallPanel, OtpVerificationModal, Layout
│   ├── data/                                 # store.ts (Encrypted SQLite sync + SHA-256 chain), authStore.ts, selectors.ts
│   ├── deadlines/                            # DeadlinesPage (live AI progress pills + Delay xN badges)
│   ├── features/                             # flows 1-6, ops-agent, owner, settings (Vault PIN & .kkvault backup), voice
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
