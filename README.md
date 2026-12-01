<div align="center">
  <img src="public/favicon.svg" width="76" height="76" alt="KarigarKhata emblem — deep emerald green and gold" />

  <h1>KarigarKhata</h1>

  <p>
    <strong>Every Gram. One Shared Record.</strong><br />
    <sub>AI-Assisted Shared Gold Ledger · Deterministic Rule Engine (Live) · Tool-Using LLM &amp; Multilingual RAG Architecture (Planned)</sub>
  </p>

  <p>
    A tamper-evident, shared gold ledger for jewellery shop owners and karigars (artisans) — built to replace one-sided paper notebooks with machine-read weights, thumbprint-verified handovers, automatic wastage checks, and dual-approval month-end settlements.
  </p>

  <p>
    <img src="https://img.shields.io/badge/AI_Workflow-Rule_Engine_Live_%7C_LLM_&_RAG_Planned-D4AF37?style=for-the-badge&labelColor=111827" alt="AI Workflow: Rule Engine Live | LLM and RAG Planned" />
    <img src="https://img.shields.io/badge/React-19.3.1-14532D?style=for-the-badge&logo=react&logoColor=F5C451" alt="React 19.3.1" />
    <img src="https://img.shields.io/badge/TypeScript-7.0.2-111827?style=for-the-badge&logo=typescript&logoColor=D4AF37" alt="TypeScript 7.0.2" />
    <img src="https://img.shields.io/badge/Vite-8.4.0-14532D?style=for-the-badge&logo=vite&logoColor=F5C451" alt="Vite 8.4.0" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4.3.5-111827?style=for-the-badge&logo=tailwindcss&logoColor=D4AF37" alt="Tailwind CSS 4.3.5" />
    <img src="https://img.shields.io/badge/Zustand-5.1.0-14532D?style=for-the-badge" alt="Zustand 5.1.0" />
    <img src="https://img.shields.io/badge/Ledger-SHA--256_Hash_Chain-D4AF37?style=for-the-badge&labelColor=111827" alt="Web Crypto SHA-256 Hash Chain" />
  </p>

  <p>
    <a href="#1-project-overview">Overview</a> •
    <a href="#3-core-features">Core Features</a> •
    <a href="#4-system-architecture">Architecture</a> •
    <a href="#9-ai--llm--rag-architecture">AI / LLM / RAG</a> •
    <a href="#7-database-architecture--domain-models">Data Model</a> •
    <a href="#11-installation--setup">Quick Start</a> •
    <a href="#16-roadmap">Roadmap</a>
  </p>
</div>

---

### At a Glance: Implemented vs. Planned AI / LLM / RAG Stack

| Layer | Implemented in This Repository (`src/`) | Planned Backend & AI Architecture ([`LANDING.md`](LANDING.md) / [`SPEC.md`](SPEC.md)) |
| :--- | :--- | :--- |
| **AI / Agent Logic** | Deterministic TypeScript rules for wastage baselines (`wastageHistory`), wedding deadline risk (`isAtRisk`), and month-end settlement drafts (`monthStatement`) | **Tool-using LLM Agent** for multilingual reminders, delay negotiation, wastage anomaly context, and settlement drafting |
| **LLM & RAG Pipeline** | *Not implemented yet* (UI previews use deterministic selectors & seeded transcripts) | **Planned RAG over Ledger & Order History** — retrieve historical job wastage, karigar voice-note transcripts, and shop terms before drafting responses *(no vector DB or embeddings in repo today)* |
| **Voice & Translation** | UI previews for Bengali, Hindi, Gujarati, Tamil, and English across WhatsApp, SMS, IVR, and Slip | **Bhashini** Indian-language STT/TTS & cross-language translation + **WhatsApp Cloud API**, SMS & IVR |
| **Ledger & Hardware** | Web Crypto **SHA-256 hash-chained** ledger (`hash.ts`), Zustand + `localStorage`, simulated scale & thumbprint | **ESP32 + RS232 Scale + R307 Fingerprint + 58 mm Thermal Printer** counter box + PostgreSQL/Firebase API |

---

## 1. Project Overview

### What is KarigarKhata?
**KarigarKhata** is a shared digital gold-accounting platform designed for India's jewellery manufacturing ecosystem. It maintains a single, append-only ledger in **grams (to 3 decimal places / milligram precision)** visible to both the jeweller (shop owner / counter staff) and the karigar (craftsman).

### Why It Was Created & Who Uses It
Across India's jewellery sector, ~62% of the market operates in the unorganised sector (`LANDING.md`). Gold is handed out to independent karigars by weight, crafted into jewellery, and settled at month-end — yet records are typically kept in a private paper notebook controlled by only one side.

| Role | App Required? | How They Interact with KarigarKhata | Core Value |
| :--- | :--- | :--- | :--- |
| **Jeweller / Counter Staff** | **Yes** (Web App) | Issues gold, receives finished pieces & scrap, tracks wedding deadlines, approves settlements | Eliminates unexplained gold losses, manual entry mistakes, and missed wedding deliveries |
| **Karigar (Artisan)** | **No** (Zero-app UX) | Confirms handovers via thumbprint at the counter; receives receipts & balance updates via **WhatsApp**, **SMS**, **Voice Call**, or **Printed Slip** in his own language | Sees the exact same gold ledger, builds a verified 6-month work record, and gets paid transparently |
| **End Customer** *(optional)* | **No** | Receives WhatsApp status updates (`expected` date or `ready` notification) previewed in-app | Clear visibility into wedding and custom jewellery delivery dates |

### Core Value Proposition
1. **Machine-Verified Weights:** Weights are read from the counter scale (simulated in the current web app) rather than typed arbitrarily.
2. **Dual-Sided Proof:** Every handover requires the karigar's thumbprint confirmation (with OTP fallback for owner-verified edge cases).
3. **Tamper-Evident Append-Only Ledger:** Entries are never edited or deleted; corrections are recorded as visible new entries linked with **SHA-256 cryptographic hashes** (`hash(previousHash + entryData)`).
4. **Fair Wastage Rules & Dual Approval:** Allowed wastage is computed deterministically (`given × wastage%`), and month-end settlements require approval from **both** owner and karigar.

---

## 2. The Problem & Solution

| Real-World Challenge | Traditional Workflow | KarigarKhata Solution |
| :--- | :--- | :--- |
| **Gold weight discrepancies** | Staff manually write or type weights into private notebooks | Automated scale capture (`LiveScalePanel`) formatted to `0.000 g` tabular figures (`grams()` in `src/lib/format.ts`) |
| **Silent record edits** | Entries can be altered after handover without the karigar knowing | Append-only `LedgerEntry[]` where each entry is sealed with `SHA-256` (`src/data/services/hash.ts`) and continuously verified (`useChainCheck`) |
| **Handover disputes** | Verbal agreements or faded paper slips | Every `goldOut`, `pieceIn`, and `scrapIn` entry captures proof (`thumb`, `otp`, `thumbOtp`, `autoCheck`, `owner`) and issues a receipt in the karigar's channel & language |
| **Unclear wastage limits** | Loss limits negotiated informally; disputes arise on return | Deterministic rule (`checkReturn`): `loss = given − (piece + scrap)` vs. `allowed = given × wastage%`, flagging any overage (`extra`) transparently |
| **Missed wedding deadlines** | Chased manually over ad-hoc phone calls | `isAtRisk()` & `ordersByRisk()` detect when a karigar's requested extension leaves zero buffer before a customer's wedding date |
| **Language & literacy barriers** | Software assumes smartphone literacy and English UI | Owner app supports native scripts (`ગુજરાતી`, `हिन्दी`, `বাংলা`, `தமிழ்`, `English`); karigar view supports WhatsApp, SMS (`1`/`2` replies), voice calls, and paper slips |

---

## 3. Core Features

All features below are implemented in the React + TypeScript codebase (`src/`):

### 3.1 Owner Onboarding, Auth & Location Selector
- **OTP Authentication (`src/auth/SignUpPage.tsx`, `src/auth/SignInPage.tsx`, `src/auth/otp.ts`):** Validates Indian 10-digit mobile numbers (`/^[6-9]\d{9}$/`) with a 6-digit OTP input (`OtpInput`), resend countdown, and simulated verification (`123456`).
- **Complete India State & City Selector (`src/auth/StateCityFields.tsx`, `src/auth/SearchableSelect.tsx`, `src/auth/indianStates.ts`, `src/data/indiaCities.json`):**
  - Searchable **State** dropdown containing all **28 Indian States and 8 Union Territories** sorted alphabetically (`36` entries).
  - Dynamic **City** dropdown disabled until a State is chosen, lazily loading **4,262** cities, towns, and district headquarters (`indiaCities.json` split into a separate ~41 kB Vite chunk), automatically clearing City when State changes, and enforcing `validateShopLocation` before submission.
- **Multi-Language Selection (`src/data/mock/demoData.ts`):** Native-script selector for Gujarati (`ગુજરાતી`), Hindi (`हिन्दी`), Bengali (`বাংলা`), Tamil (`தமிழ்`), and English.
- **4-Step Setup Wizard (`src/setup/SetupWizard.tsx`):** Plan selection (`Starter ₹499`, `Growth ₹999`, `Premium ₹1,999` + `₹5,000` one-time setup), Shop details confirmation, Counter Box (`KB-0042`) & RS232 scale `10.000 g` live test, and first karigar enrollment.

### 3.2 Gold Handover Flows (Give Gold & Receive Piece)
Implemented in two dedicated interfaces — the full desktop-first **Gold Handover** workspace (`src/handover/`) and the compact mobile-style step flows (`src/features/flow2-gold-out/`, `src/features/flow4-receive/`):
- **Give Gold / Issue Gold (`GiveGold.tsx`, `Screen22`–`Screen25`):**
  - Thumb identification (`ScanThumbStep`), order selection or inline `+ New order` creation (`createOrder`), purity (`24K`, `22K`, `18K`, `14K`), wastage `%`, labour `₹/g`, and due date terms.
  - Live animated scale (`LiveScalePanel` + `useSimulatedScale`) with overshoot/jitter simulation before settling on a `"● Stable reading"`, plus manual weight fallback.
  - Thumb confirmation (`ThumbPanel`) appends a `goldOut` entry and seals it in the SHA-256 chain.
- **Receive Piece & Automatic Wastage Check (`ReceivePiece.tsx`, `Screen41`–`Screen44`, `CheckResult.tsx`):**
  - Weighs **finished piece** and **leftover scrap** in separate steps with live balance tracking.
  - Runs `checkReturn(given, piece, scrap, wastagePct)` and `wastageHistory(...)` (comparing against the karigar's past loss % on similar items).
  - **Clean (`loss ≤ allowed`):** Appends `pieceIn`, `scrapIn`, and `wastageAllowed` entries and closes the job at `0.000 g`.
  - **Flagged (`loss > allowed`):** Marks `flaggedExtraGrams` on the order and lets the owner add a note or push the overage to the month-end settlement (`addToSettlement`).

### 3.3 Order Risk Tracking & Customer Updates (`src/features/flow3-orders/`)
- **Orders List (`Screen31OrdersList.tsx`):** Filterable (`All`, `At risk`, `Due soon`) and sorted by urgency (`ordersByRisk`: `atRisk → overdue → dueSoon → flagged → onTime → returned`).
- **Order Timeline (`Screen32OrderDetail.tsx`):** Unified chronological feed merging ledger handovers and `OrderEvent` logs (`reminder`, `voiceReply` with duration & translation note, `expectedDate`, `askedEarlier`, `called`, `dateAccepted`, `customerMessage`, `note`).
- **Risk Resolution & Customer Preview (`Screen33OrderRisk.tsx`, `Screen34CustomerUpdate.tsx`):** Owner can accept a karigar's new expected date (`acceptNewDate`, which updates `due` and logs a customer message), nudge earlier, or preview WhatsApp messages to the end customer (`tellCustomerReady`).

### 3.4 Shared Gold Account, Work Record & Month-End Settlement (`src/features/flow5-settle/`)
- **Karigars Directory & Enrollment (`Screen51KarigarsList.tsx`, `Screen14AddKarigar.tsx`):** Searchable list with open jobs, channel, flag count, live gold balance, and 3-tap thumb enrollment simulation.
- **Cryptographic Gold Account (`Screen52GoldAccount.tsx`):** Newest-first append-only ledger with highlighted correction rows and a live **SHA-256 chain verification indicator** (`useChainCheck`).
- **Verified Work Record (`Screen53WorkRecord.tsx`):** 6-month reliability scorecard (`workRecord`: jobs done, on-time `%`, average wastage `%`, flags, and bar comparison vs. agreed wastage).
- **Month-End Statement & Dual Approval (`Screen54MonthEndDraft.tsx`, `Screen55ApprovedPaid.tsx`):** Computes opening balance, gold given, gold returned + allowed wastage, closing balance, and flagged extra-loss adjustments (`monthStatement`); tracks `draft → ownerApproved → approved (simulated after 2.5s) → paid` (appending a `0 g` `payment` ledger note).

### 3.5 Zero-App Karigar View Previews (`src/features/flow6-karigar-view/`)
- **`KarigarView.tsx`:** Interactive preview showing exactly what a karigar sees without installing an app across 4 channels:
  - **WhatsApp (`Screen61WhatsApp.tsx`):** Receipts, quick-reply buttons, and voice-note interactions.
  - **SMS (`Screen63Sms.tsx`):** Plain-text localized receipts and `1 = OK` / `2 = need more days` replies.
  - **Voice Call (`Screen64VoiceCall.tsx`):** Automated spoken statement & keypad (`1 approve`, `2 question`) flow.
  - **Counter Box & Slip (`Screen65CounterBox.tsx`):** OLED hardware display simulation and thermal paper receipt slip.

### 3.6 Marketing Landing Page & Dev Design Gallery
- **Landing Page (`src/landing/LandingPage.tsx`, `HeroVisual.tsx`, `Pricing.tsx`):** Animated dual-device hero (Counter Box + Karigar WhatsApp receipt), problem/workflow sections, hardware BOM overview, comparison table, and 3-tier pricing.
- **Dev Design Gallery (`src/gallery/GalleryPage.tsx`):** Dev-only (`/gallery`, gated by `import.meta.env.DEV`) living styleguide showcasing tokens, buttons, chips, cards, `LiveScalePanel`, `ThumbPanel`, `LedgerRow`, and `TimelineItem`.

---

## 4. System Architecture

### Current Implemented Architecture (Client-Side SPA)

```mermaid
flowchart TD
    U["Jeweller / Counter Staff (Browser)"] --> R["React Router v7 (src/app/router.tsx)"]
    R --> LP["Landing & Auth (/ , /signup , /signin)"]
    R --> SW["Setup Wizard (/app/setup)"]
    R --> APP["Owner App (/app/*)"]

    LP --> LOC["Lazy India Location Chunk (indiaCities.json: 36 States/UTs, 4,262 Cities)"]
    APP --> ST["Zustand v5 Store (src/data/store.ts)"]
    SW --> ST
    LP --> ST

    ST --> SEL["Pure Business Selectors (src/data/selectors.ts)"]
    ST --> LS["localStorage Persistence (key: 'karigarkhata-shop' — shop profile only)"]
    ST --> WC["Web Crypto API (crypto.subtle SHA-256 Hash Chain)"]
    APP --> SIM["Simulated Hardware Services (scale.ts, useAutoThumb.ts, clock.ts)"]
```

### Communication & State Flow
1. **Routing & Transitions:** `createBrowserRouter` in `src/app/router.tsx` dispatches between public marketing/auth pages (`LandingPage`, `SignUpPage`, `SignInPage`), the `AppShell` workspace (`/app/*`), and the dev-only `/gallery`.
2. **State Management:** `useAppStore` (`src/data/store.ts`) holds `shop`, `karigars`, `orders`, `ledger`, `settlements`, `events`, and in-flight `issue` / `receive` drafts.
3. **Persistence:** Zustand's `persist` middleware serializes **only** `shop` (owner identity, shop name/state/city, plan, language, `setupDone`) to `localStorage` under `'karigarkhata-shop'`. Transactional sample arrays re-seed on reload and can be restored anytime via `resetSampleData()`.
4. **Ledger Sealing:** Whenever `commitIssue`, `commitReceive`, or `markPaid` appends a `LedgerEntry`, `sealEntry()` asynchronously computes its `SHA-256` hash chained from the previous entry (`GENESIS_HASH` for entry #1), and `useChainCheck()` continuously re-verifies the entire chain.

---

## 5. Technology Stack

| Layer | Technology | Version (`package.json`) | Purpose in Codebase |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | React & React DOM | `19.3.1` | Component UI, concurrent rendering |
| **Language** | TypeScript | `~7.0.2` | Strict static typing (`verbatimModuleSyntax`, `erasableSyntaxOnly`) |
| **Build Tool** | Vite (`@vitejs/plugin-react`) | `^8.4.0` (`^6.3.0`) | Fast HMR dev server (port `5173`) & chunked production builds |
| **Styling & Design System** | Tailwind CSS (`@tailwindcss/vite`) | `^4.3.5` | Custom `@theme` tokens (`theme.css`) — default Tailwind palette stripped |
| **Routing** | React Router DOM | `^7.18.7` | Nested `/app` shell routes, params, redirects, dev-only lazy route |
| **State Management** | Zustand | `^5.1.0` | Central reactive store + `localStorage` persistence for `shop` |
| **Animations** | Framer Motion | `^14.14.0` | Screen transitions, scale count-ups, check-mark animations, `reducedMotion="user"` |
| **Icons & Dates** | Lucide React & `date-fns` | `^1.84.0` & `^4.4.0` | UI iconography and calendar arithmetic (`differenceInCalendarDays`, `addDays`) |
| **Typography** | `@fontsource/space-grotesk`, `@fontsource/inter`, `@fontsource/noto-sans-devanagari`, `@fontsource/noto-sans-bengali` | `^5.3.0` | Self-hosted headings, tabular-figure UI body, and Indian script fallbacks |
| **Cryptography** | Browser Web Crypto API (`crypto.subtle`) | Native Web API | `SHA-256` hash-linking & integrity verification of the gold ledger |
| **Linting & Checks** | `oxlint` & Node `assert/strict` | `^1.95.0` & Node built-in | 116-rule static linting + `scripts/check-format.ts` unit suite |
| **Backend / Database / Auth** | *None implemented yet* | — | Currently client-side Zustand + `localStorage` + simulated OTP (`123456`) |
| **Infrastructure / DevOps** | *Not configured* | — | Standard static SPA build (`dist/`) via `npm run build` |

---

## 6. Application Workflow

```mermaid
flowchart LR
    A["1. Landing & Sign Up (/signup)"] --> B["2. Setup Wizard (/app/setup)"]
    B --> C["3. Home Dashboard (/app)"]
    C --> D["4. Give Gold (/app/handover/give or /app/issue)"]
    D --> E["5. Work in Progress & Risk Alerts (/app/orders)"]
    E --> F["6. Receive Piece & Wastage Check (/app/handover/receive or /app/receive)"]
    F -->|loss <= allowed| G["Closed Cleanly (0.000 g)"]
    F -->|loss > allowed| H["Extra Loss Flagged -> Month-End Statement"]
    G --> I["7. Gold Account & Settle (/app/karigars & /app/settle)"]
    H --> I
```

1. **Shop Registration (`/signup`):** Enter owner full name + 10-digit Indian mobile → verify simulated OTP (`123456`) → enter shop name, select **State** (28 States + 8 UTs) and **City** (dynamically loaded), and pick app language → routes to `/app/setup`.
2. **Shop Setup (`/app/setup`):** Choose subscription plan → confirm shop profile → test simulated counter box & scale (`10.000 g`) → optionally enroll first karigar with 3-step thumb scan → marks `setupDone: true` and enters `/app`.
3. **Karigar Management (`/app/karigars`, `/app/karigars/new`):** Search karigars, inspect live gold balances, add a new karigar (name, phone, language, channel: WhatsApp / SMS / Voice / No phone, simulated thumb enrollment).
4. **Gold Issuance (`GiveGold` / Flow 2):** Identify karigar by thumb → select open order or create `#A-…` order + purity/wastage/due date → read live simulated scale (`50.000 g`) or manual entry → confirm with thumb → appends `goldOut` ledger entry and displays receipt summary.
5. **Work in Progress (`/app/orders/:orderId`):** Review timeline events, handle karigar delay requests (`+N` days), check wedding buffer risk (`isAtRisk`), and preview/send customer WhatsApp updates.
6. **Piece Return & Automatic Check (`ReceivePiece` / Flow 4):** Identify karigar → pick `inProgress` job → weigh finished piece (`savePiece`) → weigh leftover scrap + thumb confirmation (`commitReceive`) → app checks `loss` vs. `allowed` and displays clean closure or flagged overage with historical comparison.
7. **Ledger, Work Record & Settlement (`/app/karigars/:id`, `/app/settle/:id`):** Inspect hash-verified ledger (`ChainCheck` badge), view 6-month verified work record, review AI-drafted month-end statement, approve (`ownerApproved` → `approved`), and record manual payment (`0 g` `payment` entry).

---

## 7. Database Architecture & Domain Models

KarigarKhata does **not** currently connect to a SQL/NoSQL database server; all entities are typed in [`src/data/models/index.ts`](src/data/models/index.ts) and managed in Zustand (`src/data/store.ts`) with `Shop` persisted to `localStorage`.

```mermaid
erDiagram
    SHOP ||--o{ KARIGAR : manages
    KARIGAR ||--o{ ORDER : assigned_to
    KARIGAR ||--o{ LEDGER_ENTRY : owns_account
    KARIGAR ||--o{ SETTLEMENT : settles_monthly
    ORDER ||--o{ LEDGER_ENTRY : tracks_gold
    ORDER ||--o{ ORDER_EVENT : logs_timeline

    SHOP {
        string name
        string city
        string state
        string plan
        string appLanguage
        boolean boxTested
        boolean setupDone
        boolean signedIn
    }

    KARIGAR {
        string id PK
        string name
        string language
        string channel
        string phone
        boolean thumbEnrolled
    }

    ORDER {
        string no PK
        string item
        string karigarId FK
        string status
        string purity
        number wastagePct
        date due
        date wedding
        number requestedExtraDays
        number flaggedExtraGrams
        boolean inSettlement
    }

    LEDGER_ENTRY {
        number no PK
        string karigarId FK
        string orderNo FK
        string kind
        number grams
        date at
        string proof
        boolean manualWeight
        string note
        string hash
    }

    ORDER_EVENT {
        string orderNo FK
        date at
        string kind
    }

    SETTLEMENT {
        string karigarId FK
        string period
        string status
        date ownerApprovedAt
        date karigarApprovedAt
        date paidAt
        number paymentEntryNo
        string question
    }
```

### Data Integrity & Transaction Rules
- **Balance Invariant:** A karigar's balance is never stored as a mutable counter; `balanceOf(ledger, karigarId)` always sums `grams` across all `LedgerEntry` records (`+` for `goldOut`/`correction`, `−` for `pieceIn`/`scrapIn`/`wastageAllowed`, `0` for `payment`).
- **Append-Only Hash Chain:** Every entry stores `hash = SHA-256(previousHash + [no, karigarId, orderNo, kind, grams.toFixed(3), at.toISOString(), proof, note?])`. Editing any historical entry breaks all subsequent hashes (`ChainCheck.status === 'broken'`).
- **Milligram Precision:** `round3()` rounds weights to 3 decimal places and normalizes `-0` to `0`.

---

## 8. API Documentation & Client Routes

### Backend REST / GraphQL APIs
**None currently implemented.** There are no backend endpoints, `fetch()` calls, or WebSocket connections in the codebase. All mutations run synchronously against the in-memory Zustand store (with simulated `setTimeout` delays for OTP, saving, and karigar settlement approval).

### Frontend Application Routes (`src/app/router.tsx`)

| Route | Component | Purpose |
| :--- | :--- | :--- |
| `/` | `LandingPage` | Product overview, animated hero, hardware breakdown, comparison, pricing |
| `/signup` | `SignUpPage` | 2-step Owner OTP registration + Shop profile (`StateCityFields`) |
| `/signin` | `SignInPage` | Owner mobile + OTP sign-in |
| `/app` | `HomePage` | Live dashboard (`totalGrams`, `dueThisWeek`, `alerts`, 4 section tiles) |
| `/app/setup` | `SetupWizard` | 4-step post-signup onboarding (Plan, Shop, Counter Box, First Karigar) |
| `/app/handover` | `HandoverHome` | Desktop-friendly Give Gold (`/give`) and Receive Piece (`/receive`) hub |
| `/app/orders` | `Screen31OrdersList` | Open/returned orders sorted by risk; detail (`/orders/:orderId`), risk (`/risk`), customer (`/customer`) |
| `/app/karigars` | `Screen51KarigarsList` | Karigars directory; add (`/new`), ledger (`/:karigarId`), work record (`/record`), karigar preview (`/view`) |
| `/app/settle` | `SettleTab` | Month-end settlements list & statement approval (`/settle/:karigarId`) |
| `/app/issue/*` | `Screen22`–`Screen25` | 3-step Issue Gold flow (`/issue`, `/issue/terms`, `/issue/weigh`, `/issue/done`) |
| `/app/receive/*` | `Screen41`–`Screen44` | 3-step Receive Piece flow (`/receive`, `/receive/piece`, `/receive/scrap`, `/receive/result`) |
| `/app/settings` | `SettingsScreen` | App language switcher and `resetSampleData()` action |
| `/gallery` | `GalleryPage` | **Dev-only** (`import.meta.env.DEV`) design system & component showcase |

---

## 9. AI / LLM / RAG Architecture

**Current Status: Not Implemented.**

Inspecting the entire repository confirms there are **no** LLM SDKs, API keys, embedding models, vector databases, or RAG retrieval pipelines in `package.json` or `src/`.

What currently exists in the app under "AI agent" labels are **deterministic client-side rules and seeded demo transcripts**:
- **Wastage Baseline (`wastageHistory` in `src/data/selectors.ts`):** Computes the karigar's historical average loss percentage across earlier returned orders matching the same item noun (e.g. `necklace`, `bangles`), falling back to all earlier returned orders.
- **Deadline Risk Detection (`isAtRisk` & `homeAlerts` in `src/data/selectors.ts`):** Compares `wedding` date against `expectedDate(order)` (`due + requestedExtraDays`).
- **Month-End Drafts (`monthStatement` in `src/data/selectors.ts`):** Aggregates monthly opening balance, gold issued, gold returned/allowed, closing balance, and flagged extra loss directly from `LedgerEntry[]`.
- **Voice/Message Transcripts (`src/data/mock/demoData.ts` & `src/features/flow6-karigar-view/`):** Static/seeded multilingual message previews (`"Need 2 more days, stone setting left"`, translated from Bengali).

---

## 10. Hardware Integration

**Current Status: Simulated in Software (`useSimulatedScale`, `useAutoThumb`, `Screen65CounterBox`).**

There is currently **no** Web Serial (`navigator.serial`), WebUSB, Web Bluetooth, or ESP32 firmware code in this repository.
- **Simulated Scale (`src/data/services/scale.ts`):** `useSimulatedScale(target, start)` emulates an RS232 scale settling through overshoot/jitter steps (`0.43 → 0.82 → 1.0032 → 0.9992 → 1.00004 → 1.0 × target`) before locking `"● Stable reading"`. On `/app/receive*`, wide desktop screens show `DemoControls` (`src/app/DemoControls.tsx`) to toggle returned weights between `'clean'` and `'over'` limit.
- **Simulated Thumbprint (`src/handover/useAutoThumb.ts`, `src/components/ThumbPanel.tsx`):** Transitions `waiting → scanning → matched` with animated feedback and optional OTP fallback.
- **Planned Hardware Architecture (documented in [`LANDING.md`](LANDING.md)):** One counter box per shop (~₹4,000–6,500) combining an ESP32 microcontroller, MAX3232 RS232-to-TTL converter (reading existing jeweller precision scales), R307 fingerprint sensor (matching templates locally on-device), 58 mm thermal printer, and OLED display with Confirm/Cancel buttons.

---

## 11. Installation & Setup

### Prerequisites
- **Node.js** `>= 20` (tested on Node `v24.7.0`)
- **npm** `>= 10`

### Step-by-Step Local Setup

```bash
# 1. Clone the repository
git clone https://github.com/nandinireddy-02/karigarkatha.git
cd karigarkatha

# 2. Install dependencies
npm install

# 3. (Optional) Copy environment template — no variables are required to run today
cp .env.example .env

# 4. Start the Vite development server (http://localhost:5173)
npm run dev
```

### Production Build & Local Preview

```bash
# Type-check with TypeScript and bundle to dist/
npm run build

# Preview the production bundle locally
npm run preview
```

---

## 12. Environment Variables

The application runs completely client-side and requires **zero environment variables**. Only Vite's built-in `import.meta.env.DEV` boolean is checked in [`src/app/router.tsx`](src/app/router.tsx) to include the `/gallery` route during local development.

A template is provided in [`.env.example`](.env.example). Note that [`.gitignore`](.gitignore) excludes `.env` and `.env.*` from version control.

---

## 13. Security & Data Privacy

| Area | Current Implementation | Notes & Limitations |
| :--- | :--- | :--- |
| **Ledger Tamper Detection** | `crypto.subtle.digest('SHA-256', ...)` (`src/data/services/hash.ts`) | Real cryptographic hash-chaining in browser memory; verified continuously by `verifyChain()` (`useChainCheck.ts`). Because state is in-memory/client-side, persistence across sessions requires a backend ledger store in production. |
| **Authentication** | Mobile format check (`/^[6-9]\d{9}$/`) + simulated 6-digit OTP (`OTP_CODE = '123456'` in `src/auth/otp.ts`) | Prototype authentication only; not connected to an SMS/OTP provider or session JWT backend. |
| **Input Validation** | `validateShopLocation`, `mobileError`, inline form checks | Enforces required shop name, valid Indian State/UT from `indianStates`, and valid City belonging to that State before submission. |
| **Local Persistence** | `localStorage` key `'karigarkhata-shop'` (`src/data/store.ts`) | Stores only non-secret shop profile fields (`shop`); no API keys, passwords, or biometric images are stored. |
| **Accessibility & Motion** | `MotionConfig reducedMotion="user"` (`src/main.tsx`), ARIA roles (`combobox`, `listbox`, `radiogroup`, `alert`) | Respects OS reduced-motion preferences and provides accessible keyboard controls across custom dropdowns and OTP boxes. |

---

## 14. Project Folder Structure

```text
karigarkatha/
├── .env.example                  # Environment variable template (none required currently)
├── .oxlintrc.json                # Oxlint configuration (React, TypeScript, OXC plugins)
├── DESIGN.md                     # "Ledger green & gold" UI/UX & motion specification
├── LANDING.md                    # Product pitch facts, hardware BOM, and market data
├── SPEC.md                       # Complete 6-flow screen specification & demo scenarios
├── index.html                    # HTML entry point
├── package.json                  # Dependencies and npm scripts
├── tsconfig*.json                # Strict TypeScript configs (app & node)
├── vite.config.ts                # Vite 8 + React + Tailwind v4 config (port 5173)
├── public/
│   └── favicon.svg               # Emerald green & gold KarigarKhata icon
├── scripts/
│   └── check-format.ts           # Unit test suite for number, currency, date & initial formatters
└── src/
    ├── main.tsx                  # App mount, seed ledger hash-sealing, MotionConfig
    ├── app/                      # AppShell, router, typed paths, AppTopBar, DemoControls
    ├── auth/                     # SignUpPage, SignInPage, OTP hook, SearchableSelect, StateCityFields, indianStates
    ├── components/               # Reusable design system primitives (LiveScalePanel, ThumbPanel, LedgerRow, Cards, Buttons)
    ├── data/
    │   ├── indiaCities.json      # 36 Indian States/UTs -> 4,262 cities/towns/district HQs (lazy-loaded chunk)
    │   ├── plans.ts              # Subscription plans & feature matrix
    │   ├── selectors.ts          # Pure computations (balances, wastage check, risk, statements, work record)
    │   ├── store.ts              # Zustand store + SHA-256 entry sealing + localStorage persistence
    │   ├── useChainCheck.ts      # Live ledger hash-chain verification hook
    │   ├── mock/demoData.ts      # SPEC-consistent demo shop, karigars, orders, ledger & events
    │   ├── models/index.ts       # Domain TypeScript types
    │   └── services/             # hash.ts (Web Crypto), scale.ts (simulated scale), clock.ts (demo clock)
    ├── features/
    │   ├── flow1-setup/          # Screen14AddKarigar
    │   ├── flow2-gold-out/       # Screen22–25 Issue gold screens
    │   ├── flow3-orders/         # Screen31–34 Orders, timeline, risk, customer WhatsApp preview
    │   ├── flow4-receive/        # Screen41–44 Receive piece, scrap, clean/flagged results
    │   ├── flow5-settle/         # Screen51–55 Karigars, ledger, work record, month-end draft & approval
    │   ├── flow6-karigar-view/   # Screen61–65 WhatsApp, SMS, Voice Call, Counter Box & Slip previews
    │   └── settings/             # App language & demo data reset
    ├── gallery/                  # Dev-only component & token gallery (/gallery)
    ├── handover/                 # Desktop Gold Handover flows (GiveGold, ReceivePiece, ScanThumb, CheckResult)
    ├── home/                     # Post-login HomePage dashboard & SectionPage summaries
    ├── landing/                  # Marketing LandingPage, animated HeroVisual, Pricing
    ├── lib/                      # Formatters (grams, INR, dates, initials), cn(), Web Vibration haptics
    ├── setup/                    # 4-step post-signup SetupWizard
    └── theme/                    # Tailwind v4 @theme design tokens (theme.css, tokens.ts, fonts.ts)
```

---

## 15. Screenshots & Interactive Demo

No static screenshot binaries are committed in the repository. Instead, you can explore every screen interactively via `npm run dev` at `http://localhost:5173`:

| Screen / Experience | Route | Highlights |
| :--- | :--- | :--- |
| **Landing & Animated Hero** | `/` | Live Counter Box + Karigar WhatsApp receipt illustration, problem cards, 5-step walkthrough, pricing |
| **Shop Registration** | `/signup` | 2-step mobile OTP (`123456`) + searchable 36-State / 4,262-City selector + native language picker |
| **Setup Wizard** | `/app/setup` | Plan picker, shop details, live `10.000 g` counter-box scale test, and thumb enrollment |
| **Owner Home Dashboard** | `/app` | Computed gold out (`g`), orders due this week, active alerts, and 4 section cards |
| **Gold Handover Workspace** | `/app/handover` | Full-screen **Give Gold** and **Receive Piece** flows with `LiveScalePanel`, `ThumbPanel`, and wastage check |
| **Shared Gold Account** | `/app/karigars/suresh` | Append-only ledger with live SHA-256 chain verification badge (`Verified` / `Broken`) |
| **Karigar Channel Previews** | `/app/karigars/suresh/view` | Toggle between **WhatsApp**, **SMS**, **Voice Call**, and **Counter Box & Printed Slip** |
| **Component Gallery** *(dev)* | `/gallery` | Interactive design-system preview (available when running `npm run dev`) |

---

## 16. Roadmap

### Completed (Implemented in Current Codebase)
- [x] Marketing landing page with animated counter-box & WhatsApp visual (`LandingPage`, `HeroVisual`, `Pricing`)
- [x] Two-step shop sign-up & sign-in with simulated OTP (`SignUpPage`, `SignInPage`)
- [x] Searchable India State (all 28 States + 8 UTs) & dynamically filtered City selector (`4,262` cities)
- [x] 4-step post-signup `SetupWizard` with simulated scale test and thumb enrollment
- [x] Complete 6-flow owner app (`GiveGold`, `ReceivePiece`, `Orders`, `Karigars`, `Settle`, `Settings`)
- [x] Deterministic wastage check (`checkReturn`) and historical item-wise comparison (`wastageHistory`)
- [x] Client-side append-only ledger with real Web Crypto `SHA-256` hash chaining & verification (`useChainCheck`)
- [x] Interactive Flow 6 previews for WhatsApp, SMS, Voice Call, and Counter Box + Printed Slip

### Planned (Architecture & Product Targets from `SPEC.md` & `LANDING.md`)
- [ ] **Backend API & Persistent Database:** FastAPI or Node.js API backed by PostgreSQL / Firebase for multi-device sync and durable append-only ledger storage
- [ ] **Real OTP & Auth Session Management:** Production SMS OTP verification and multi-staff role-based access control
- [ ] **Hardware Counter Box Integration:** ESP32 + MAX3232 RS232/USB scale reader, R307 on-device fingerprint matching, 58 mm thermal slip printing, and offline-first sync queue
- [ ] **Live Multilingual Messaging & Voice AI:** WhatsApp Cloud API, SMS gateway, IVR voice calls, Bhashini Indian-language STT/TTS/translation, and tool-using LLM agent for automated follow-ups and settlement drafting

---

## 17. Testing & Deployment

### Verification Commands
All checks currently defined in [`package.json`](package.json):

```bash
# 1. TypeScript type-checking
npm run typecheck

# 2. Static linting (Oxlint — React, TypeScript, OXC rules)
npm run lint

# 3. Formatter unit tests (Node built-in assert/strict on grams, INR, dates, initials)
npm run check:format

# 4. Full production build check (tsc -b && vite build)
npm run build
```

> **Note:** End-to-end browser tests (Playwright/Cypress) and component unit test runners (Vitest) are not currently configured in `package.json`.

### Deployment
Because the current application builds to static assets (`dist/`) via `npm run build`, it can be deployed to any static host or CDN (Vercel, Netlify, Cloudflare Pages, GitHub Pages, or Nginx) configured with **SPA history fallback** rewriting all routes to `/index.html` (required for `createBrowserRouter` paths such as `/signup` and `/app/*`).

---

## 18. Contributing

Contributions are welcome! To keep code quality consistent with the repository standards:

1. Fork the repository and create a descriptive feature branch (`git checkout -b feat/your-feature`).
2. Follow the design tokens in [`src/theme/theme.css`](src/theme/theme.css) and [`DESIGN.md`](DESIGN.md) — avoid arbitrary hex colors outside `@theme`.
3. Keep domain computations pure inside `src/data/selectors.ts` and route strings centralized in `src/app/paths.ts`.
4. Before opening a pull request, ensure all checks pass with **0 errors and 0 warnings**:
   ```bash
   npm run typecheck && npm run lint && npm run check:format && npm run build
   ```

---

## 19. License & Credits

- **License:** No `LICENSE` file is currently present in the repository, and [`package.json`](package.json) marks the project as `"private": true`. All rights remain with the repository author unless a license is explicitly added.
- **Developed By / Authors:** **Nandini Reddy** & **ArunSudhaveni**
- **Repository:** [`nandinireddy-02/karigarkatha`](https://github.com/nandinireddy-02/karigarkatha)
