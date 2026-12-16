<div align="center">
  <img src="public/favicon.svg" width="88" height="88" alt="KarigarKhata — Deep Forest Emerald & Antique Gold" />

  <h1>KarigarKhata</h1>

  <p>
    <strong>Every Gram. One Shared Record.</strong><br />
    <sub>AI-Powered Jewellery Workshop OS · Real-Time Multilingual Voice AI · 4-Layer Hybrid Call-Memory RAG · Meta WhatsApp Native PDFs</sub>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Voice_Stack-Asterisk_20_ARI_%2B_Faster--Whisper_%2B_Edge--TTS_%2B_Lyzr-0F3D2E?style=for-the-badge&labelColor=06140F" alt="Asterisk ARI + Faster-Whisper + Edge-TTS + Lyzr" />
    <img src="https://img.shields.io/badge/RAG_Engine-4--Layer_Hybrid_(0ms_Live_Lag)-0F3D2E?style=for-the-badge&labelColor=06140F" alt="4-Layer Hybrid RAG" />
    <img src="https://img.shields.io/badge/WhatsApp_Cloud-v25.0_PDF_Media_%26_Webhook_Hardened-14532D?style=for-the-badge" alt="WhatsApp Cloud v25.0" />
    <img src="https://img.shields.io/badge/8_Indian_Languages-Live_Whole--Site_Translation-D4AF37?style=for-the-badge&labelColor=111827" alt="8 Indian Languages" />
    <img src="https://img.shields.io/badge/Security-AES--256--GCM_%2B_Aadhaar_KYC_%2B_SMS_OTP-D4AF37?style=for-the-badge&labelColor=111827" alt="AES-256-GCM + Aadhaar KYC" />
  </p>

  <p>
    <a href="#-ai-voice-call-agent-architecture">Voice AI Architecture</a> •
    <a href="#-4-layer-hybrid-call-memory-rag-engine">4-Layer RAG</a> •
    <a href="#-latest-product--platform-updates">Latest Updates</a> •
    <a href="#-whatsapp-ops-pdf-settlements--security">WhatsApp &amp; Security</a> •
    <a href="#-pricing-plans">Pricing</a> •
    <a href="#-api-endpoints-reference">API Reference</a> •
    <a href="#-quick-start--verification">Quick Start</a>
  </p>
</div>

---

## 🎙 AI Voice Call Agent Architecture

<div align="center">
  <img src="docs/images/karigarkhata-voice-architecture.jpg" alt="KarigarKhata — AI Voice Call Agent System Architecture" width="100%" />
  <br />
  <sub><em>End-to-end real-time Voice AI call architecture — from the KarigarKhata Web App through FastAPI, Call-Memory RAG, RTP Media Bridge (UDP :40000), Faster-Whisper STT, Lyzr AI, Edge-TTS, and Asterisk 20 PBX.</em></sub>
</div>

### Step-by-Step Live Call Flow
1. **Trigger:** The owner clicks **Call**; the app sends `karigar`, `order_id`, `gold_weight`, and `language` to `POST /api/karigar-voice/local-call`.
2. **Pre-Call RAG:** Backend retrieves a grounded `[PRE-CALL MEMORY BRIEF]` from past calls (last stage, promised deadline, `delay_count`, and unresolved gaps).
3. **0ms Pre-Synthesis & Originate:** The opening greeting is pre-synthesized via Edge-TTS while Asterisk originates the call via ARI (`:8088`).
4. **Answer & Bridge:** Karigar answers on SIP softphone (`Ext. 1001 / 1002`) → `StasisStart` connects Mixing Bridge + `externalMedia` RTP channel.
5. **Real-Time RTP Stream:** Caller audio streams as 20 ms G.711 μ-law 8 kHz RTP packets to `asyncio` UDP `:40000` (with VAD `RMS ≥ 350`, `520 ms` silence turn-end, and echo guard while AI speaks).
6. **Local Free STT:** `faster-whisper` (local, `int8` CPU) resamples μ-law 8 kHz → PCM 16 kHz and auto-detects/transcribes speech at zero API cost.
7. **Credit-Safe Lyzr Brain:** Persona **"Ananya"** (coordinator) uses ledger context + RAG brief + conversation history, filters STT noise to save credits, and detects `[END_CALL]`.
8. **Neural Multilingual TTS:** Microsoft Edge-TTS (`en-IN-NeerjaNeural` / regional voices, with Piper / macOS `say` fallback) streams sentence-chunked μ-law audio back over RTP.
9. **Live Call Monitor:** Frontend polls `/api/karigar-voice/rtp-stats` every `1.5 s` for live transcripts, AI replies, and call state.
10. **Auto-Hangup & Re-Index:** On `[END_CALL]` (or after 7 turns), ARI hangs up automatically, saves the transcript + encrypted `.wav.enc` recording, and auto-indexes the call into RAG.

---

## 🚀 Latest Product & Platform Updates

| Feature Area | What's New | Implementation |
| :--- | :--- | :--- |
| **Multi-Metal & Manual Handover** | **Thumb** & **Camera** verification options; manual Karigar selection or inline `+ Add new karigar`; **Gold, Silver, Diamond & Platinum** metal selector; `24K / 22K / 18K / 14K / 999 / 925` purities; **100% manual gram weight entry** (zero hardcoded defaults). | `src/handover/GiveGold.tsx` |
| **Mandatory Aadhaar KYC** | **12-digit Aadhaar validation** (`^[2-9]\d{11}$`) required whenever onboarding/adding a new Karigar, plus inline KYC badge & verification on Karigar Profiles (`XXXX XXXX 1234` masked storage). | `KarigarForm.tsx`, `KarigarProfile.tsx`, `store.ts` |
| **Whole-Site Live Translation** | Real-time DOM + `MutationObserver` translator across **8 Indian languages** (`English`, `తెలుగు`, `हिन्दी`, `বাংলা`, `தமிழ்`, `मराठी`, `ગુજરાતી`, `ಕನ್ನಡ`) with `localStorage` caching and instant English restore. | `src/i18n/SiteTranslator.tsx`, `src/main.tsx` |
| **Live Backend Notifications** | Bell popover powered exclusively by real backend events (`/api/ops-agent/audit` + `/api/karigar-voice/call-logs`) with **Clear all** — zero dummy/static alerts. | `src/components/Layout.tsx` |
| **Global Back Navigation** | Persistent **Back** button in the top header bar on every `/app/*` workspace page. | `src/components/Layout.tsx` |
| **Auto-Sync Order Progress** | Order cards automatically sync AI-extracted `work_stage`, `completion_pct`, confirmed due dates, and `Delay xN` risk pills from completed calls. | `GET /api/ops-agent/order-progress`, `DeadlinesPage.tsx` |
| **9:00 AM IST Morning Briefing** | Daily scheduled + 1-tap WhatsApp Owner Briefing combining due/overdue orders, wedding risks, and RAG `delay_count >= 2` alerts. | `morning_briefing.py`, `scheduler.py`, `HomePage.tsx` |
| **1-Tap Native WhatsApp PDF Bills** | Post-SMS-OTP Gold Settlement PDF (`%PDF-1.4`) uploaded directly to Meta Graph API `/media` and delivered as a downloadable WhatsApp `document` attachment. | `settlement_pdf.py`, `whatsapp_client.py`, `AccountsPage.tsx` |
| **WhatsApp Cloud Hardening** | 5xx exponential backoff retries (up to 3 attempts), `X-Hub-Signature-256` webhook HMAC verification, delivery status tracking (`sent`/`delivered`/`read`/`failed`), and IST date-keyed scheduler idempotency. | `whatsapp_client.py`, `ops_agent.py`, `audit_store.py` |
| **Updated Pricing & Purities** | **Free (`₹0 forever`) / Basic (`₹2,999/mo`) / Pro (`₹5,999/mo`) / Premium (`₹9,999/mo`)** — all metals & purities supported; updated landing page and Setup Wizard. | `src/data/plans.ts`, `Pricing.tsx`, `SetupWizard.tsx` |

---

## 🧠 4-Layer Hybrid Call-Memory RAG Engine

<div align="center">
  <img src="docs/assets/rag-architecture.jpg" alt="KarigarKhata — 4-Layer Hybrid Call-Memory RAG Architecture" width="100%" />
  <br />
  <sub><em>4-Layer Hybrid Call-Memory RAG Architecture — offline-capable dense + BM25 + recency retrieval, strict Karigar isolation, and 0ms pre-call prompt injection.</em></sub>
</div>

Implemented in [`call_memory_rag.py`](Voice-call-ai%20Agent%20copy/backend/app/services/rag/call_memory_rag.py) and persisted in `backend/data/call_rag_index.json` (AES-256-GCM encrypted at rest):

1. **Layer 1 — STT Noise Filter & Dual-Granularity Storage:**
   - Strips filler STT noise (*"Hello. Hello. Huh?"*, empty turns) and stores both **Structured Memory Cards** and **Turn-Level Semantic Chunks** (`window=3`, `step=2` with `192`-dim L2-normalized vectors), strictly deduplicated by `call_id`.
2. **Layer 2 — Hybrid Retrieval & Strict Metadata Isolation:**
   - Pre-filters by `karigar_phone` (last 10 digits) or `karigar_name` (**zero cross-Karigar leakage**) and ranks via `0.55 * dense_cosine + 0.25 * bm25_norm + 0.20 * recency_decay`.
3. **Layer 3 — Temporal Progression & Gap Detection:**
   - Tracks `delay_count`, last stated progress/deadline, and missing facts (`unresolved_questions`) into a concise 3-line `[PRE-CALL MEMORY BRIEF]`.
4. **Layer 4 — Zero-Lag Pre-Call Injection & Auto-Backfill:**
   - Injected into `prewarm_greeting()` and `base_prompt` before pickup (`0 ms` live turn overhead); auto-backfills from `call_logs.json` on startup.

---

## 🔐 WhatsApp Ops, PDF Settlements & Security

| Subsystem | Module(s) | Technical Guarantees |
| :--- | :--- | :--- |
| **AES-256-GCM Encryption at Rest** | `vault_crypto.py`, `rtp_bridge.py`, `settlement_pdf.py` | 12-byte random nonce per write for `.wav.enc`, `.pdf.enc`, `call_logs.json`, `call_rag_index.json`, and `otp_audit.json`; plaintext `.wav`/`.pdf` removed immediately after encryption. |
| **Encrypted SQLite Vault DB** | `vault_db.py`, `routes/vault.py`, `store.ts` | Persists shop profile, karigars, orders, ledger, contacts, and settlements in `karigarkhata_vault.db` with AES-256 encrypted sensitive columns + `.kkvault` backup export. |
| **5-Minute Signed Media URLs** | `signed_urls.py`, `routes/security.py` | Strict `os.path.basename` path-traversal checks (`400`), `hmac.compare_digest` + `300s` expiry (`403`), and in-memory decrypted streaming (`Cache-Control: no-store`). |
| **2s Call-to-WhatsApp Dispatcher** | `autonomous_loop.py`, `call_analyzer.py`, `date_extract.py` | Polls completed calls every `2 s`, extracts grounded spoken facts & multilingual dates, and sends Meta WhatsApp Cloud `v25.0` customer updates automatically. |
| **Android SMS Gateway OTP** | `otp_service.py`, `sms_gateway.py` | Real SMS OTP delivery via Android SMS Gateway for Gold Settlement approval (with `BYPASS_AUTH_OTP` toggle in `src/auth/otp.ts` for fast login demos). |
| **Rate Limiting & PII Masking** | `rate_limit.py`, `logging.py`, `.gitignore` | Sliding-window rate limits (`/api/otp/*` `5/min`, `/local-call` `10/min`, `/api/ops-agent/*` `30/min`), strict CORS origins, and `PiiMaskingFilter` scrubbing phones & tokens from logs. |

---

## 💳 Pricing Plans

> **Every plan works for gold, silver and all purities.**
> *Counter box – coming soon · Always free for karigars*

| Plan | Price | Included Capabilities |
| :--- | :--- | :--- |
| **Free** | `₹0 forever` | Shared ledger (all metals), weight entry + karigar OTP confirm, 30 SMS/month |
| **Basic** | `₹2,999/month` | + unlimited SMS, wastage check, printable slips |
| **Pro** *(Most popular)* | `₹5,999/month` | + WhatsApp, AI settlements, all languages, customer updates, 3 staff |
| **Premium** | `₹9,999/month` | + AI voice calls (fair use), voice-note translation, unlimited staff, priority support |

---

## 🔌 API Endpoints Reference

| Group | Endpoints | Notes |
| :--- | :--- | :--- |
| **Voice & RAG** | `POST /api/karigar-voice/local-call`, `POST /api/karigar-voice/translate-speak`, `GET /api/karigar-voice/rtp-stats`, `GET/POST /api/karigar-voice/call-logs`, `GET /api/karigar-voice/rag-memory`, `POST /api/karigar-voice/rag-reindex` | Asterisk ARI + RTP + 4-Layer RAG |
| **Ops Agent & PDF** | `GET /api/ops-agent/status`, `GET /api/ops-agent/audit`, `GET /api/ops-agent/order-progress`, `POST /api/ops-agent/morning-briefing/send`, `POST /api/ops-agent/settlement/statement`, `GET /api/ops-agent/settlement/statement/{filename}`, `POST /api/ops-agent/autopilot/*` | Meta WhatsApp `v25.0` + PDF Media |
| **WhatsApp Webhook** | `GET /api/ops-agent/whatsapp/webhook`, `POST /api/ops-agent/whatsapp/webhook` | `WHATSAPP_VERIFY_TOKEN` + `X-Hub-Signature-256` |
| **SMS OTP** | `GET /api/otp/status`, `POST /api/otp/send`, `POST /api/otp/verify`, `GET /api/otp/audit` | Android SMS Gateway (`5/min` limit) |
| **Vault & Media** | `GET /api/vault/state`, `PUT /api/vault/state`, `POST /api/vault/backup-bundle`, `GET /api/security/signed-url`, `GET /api/security/media/{resource_type}/{filename}` | Encrypted SQLite + 300s HMAC streaming |

---

## ⚡ Quick Start & Verification

> [!IMPORTANT]
> **Local Requirements (Must be installed before running):**  
> The app will **only run** after installing these prerequisites and setting up both the frontend and backend environments below.

### 0. Prerequisites (Download & Install Locally)

1. **Node.js (v18+ or v20+) & npm** — required to run the React + Vite frontend (`node -v`, `npm -v`).
2. **Python 3.11+** — required for the FastAPI backend, RAG engine, and Voice AI pipeline (`python3 --version`).
3. **FFmpeg** — required for audio processing (`av` / `faster-whisper`):
   - macOS: `brew install ffmpeg`
   - Ubuntu/Debian: `sudo apt update && sudo apt install -y ffmpeg`
   - Windows: `winget install Gyan.FFmpeg`
4. **Git** — to clone the repository.
5. **Optional (only if testing live SIP calls / local LLM fallback):**
   - **Docker Desktop** (for running Asterisk 20 PBX via `Voice-call-ai Agent copy/docker-compose.yml`) + a **SIP Softphone** (e.g., Zoiper / Linphone on Ext. `1001` or `1002`).
   - **Ollama** (optional local LLM fallback).
   - *Note:* `faster-whisper` speech models download automatically on first voice-call run.

### 1. Environment & Dependency Setup

```bash
# 1. Clone the repo
git clone https://github.com/nandinireddy-02/karigarkatha.git
cd karigarkatha

# 2. Install Frontend dependencies
npm install

# 3. Create Backend virtual environment & install Python dependencies
cd "Voice-call-ai Agent copy/backend"
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt

# 4. Create Backend .env from example (add your API keys if using Lyzr / WhatsApp / SMS OTP)
cp .env.example .env
cd ../..
```

### 2. Start Frontend & Backend

```bash
# Terminal 1 — Frontend (http://localhost:5173)
npm run dev -- --host 0.0.0.0 --port 5173

# Terminal 2 — Backend (http://127.0.0.1:8000)
cd "Voice-call-ai Agent copy/backend"
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 3. Run Automated Verification Suites

```bash
# Backend Tests (Pytest)
cd "Voice-call-ai Agent copy/backend"
.venv/bin/pytest \
  tests/test_whatsapp_hardening.py \
  tests/test_security_vault.py \
  tests/test_new_features.py \
  tests/test_call_rag.py \
  tests/test_call_fixes.py \
  tests/test_voice_pipeline.py \
  tests/test_ops_agent.py \
  tests/test_otp_service.py \
  -v --noconftest

# Frontend: Lint + Strict TypeScript + Production Vite Build
npm run lint && npm run typecheck && npm run build
```

---

## 📂 Repository Layout

```text
karigarkatha/
├── docs/
│   ├── assets/rag-architecture.jpg           # 4-Layer Hybrid RAG architecture diagram
│   └── images/karigarkhata-voice-architecture.jpg  # AI Voice Call Agent architecture diagram
├── src/                                      # React 19 + TypeScript + Vite 8 workspace
│   ├── accounts/                             # AccountsPage (PDF + WhatsApp) & SettlementDetailPage
│   ├── app/                                  # AppShell, router (React.lazy), paths
│   ├── auth/                                 # SignInPage, SignUpPage, otp.ts (BYPASS_AUTH_OTP toggle)
│   ├── components/                           # Layout (Back + Live Alerts), KarigarVoiceCallPanel, OtpVerificationModal
│   ├── data/                                 # store.ts (SQLite sync + SHA-256 chain), plans.ts, models/
│   ├── deadlines/                            # DeadlinesPage (live AI progress pills + Delay xN badges)
│   ├── features/                             # flows 1-6, ops-agent, owner, settings, voice
│   ├── handover/ & home/ & people/           # GiveGold (Thumb/Camera, Metal, Manual Weight), KarigarProfile (Aadhaar KYC)
│   ├── i18n/SiteTranslator.tsx               # Whole-website live translator (8 Indian languages)
│   └── services/                             # opsAgentApi.ts, otpApi.ts
└── Voice-call-ai Agent copy/backend/
    ├── requirements.txt                      # FastAPI, Cryptography, PyJWT, Edge-TTS, PyAV, Faster-Whisper, NumPy
    ├── app/
    │   ├── api/routes/                       # auth, karigar_voice, ops_agent, otp, security, vault
    │   ├── core/                             # security_guard, rate_limit, logging (PII masking)
    │   ├── integrations/telephony/           # asterisk_ari_listener, rtp_bridge (.wav.enc)
    │   └── services/
    │       ├── rag/call_memory_rag.py        # 4-Layer Hybrid Call-Memory RAG Engine
    │       ├── security/                     # vault_crypto.py, signed_urls.py, vault_db.py
    │       ├── ops_agent/                    # autonomous_loop, morning_briefing, settlement_pdf, whatsapp_client
    │       ├── otp/                          # otp_service, sms_gateway (Android SMS)
    │       └── speech/                       # lyzr_voice_pipeline, call_history_store
    └── tests/                                # Automated unit & integration test suites
```

---

## 👥 Authors & Repository

- **Authors:** **Nandini Reddy** & **ArunSudhaveni**
- **Repository:** [`nandinireddy-02/karigarkatha`](https://github.com/nandinireddy-02/karigarkatha)
