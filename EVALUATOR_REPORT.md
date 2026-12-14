# KarigarKhata: Evaluator-Perspective Report

**Scope and limits:** The Chrome extension could not connect, so the UI was not clicked through or seen rendered. Findings come from the running backend (59 endpoints probed with `curl`), the route map, page code and the test suite. Click through every page once before recording. Visual quality is unverified.

---

## 1. Fix before recording (senior developer view)

### Unauthenticated endpoints

These answered HTTP 200 with no token:

| Endpoint | Result | Risk |
|---|---|---|
| `GET /api/vault/state` | 200 | Owner vault data |
| `GET /api/ops-agent/audit` | 200 | Phone numbers, message IDs |
| `GET /api/karigar-voice/call-logs` | 200 | Call records |
| `GET /api/otp/audit` | 200 | OTP records |
| `GET /api/ops-agent/work-record/{id}` | 200 | Karigar work records |
| `POST /api/ops-agent/morning-briefing/send` | 200 | Anyone can trigger a real WhatsApp send |

`customers`, `calls`, `dashboard` and `settings` correctly return 401. The `ops-agent` router declares no auth dependency, yet the README markets a "Zero Trust Security Vault".

**Fix:** add `dependencies=[Depends(require_owner_auth)]` to the ops-agent, karigar-voice, vault and otp routers. Keep the Meta webhook GET and POST public. They have their own HMAC signature check.

### Other developer-facing issues

- README claims "44/44 tests". The suite now has 73 tests, and one (`test_integrations.py::test_agent_config_and_integrations_endpoint`) fails because `LYZR_API_KEY` is set locally. Make the test environment-independent and update the README.
- Two codebases exist: the root React app and `Voice-call-ai Agent copy/` (own frontend, docker). The "copy" name looks unfinished. Rename it or explain it.
- `OpsAgentPage.tsx` is 2,003 lines. Acknowledge it should be split.
- Runtime data (`ops_agent_audit.json`, `ops_scheduled_jobs.json`, `call_rag_index.json`) is tracked and modified. Add it to `.gitignore`.

---

## 2. Page-by-page notes

| Page | Strength | What evaluators will probe |
|---|---|---|
| Landing `/` | "Like a bank account, in grams" is clear and strong | Pitch (fair gold tracking) differs from README (Voice-AI + RAG). Pick one opening story |
| Sign up / Sign in | First impression of security | Wrong password, empty fields, loading state |
| Setup wizard | Shows onboarding care | Can a new user finish without help? |
| Handover (give gold) | Core feature: weigh, terms, confirm | Zero, negative, non-numeric, huge weights |
| Receive piece | Wastage check `loss <= given x wastage%` is the best demo moment | Show one pass and one fail |
| People / karigar profile | Per-karigar history | Empty state with no karigars |
| Deadlines / order detail | Risk and customer-update pages feel real | Wedding-date risk visibility |
| Accounts / settlement | PDF statement | PDF opens, numbers match ledger |
| Voice AI | The wow feature | Telephony is `mock`. Say so |
| Ops Agent | Autopilot, morning briefing | Largest page. Rehearse it |
| Karigar view | Karigar side in local language | Language switching |

---

## 3. Senior AI engineer view

**Strengths**
- Real hybrid retrieval: dense vectors + BM25 + recency. A live probe returned in 1.85 ms.
- Per-karigar memory isolation.
- The call watcher extracts only spoken facts, which answers the hallucination question.

**Questions to prepare for**
1. What produces the 192-dim vectors? If they are not a trained embedding model, say so plainly.
2. Any retrieval evaluation? Even 10 hand-labelled queries with precision/recall helps.
3. `rag-memory` showed 21 indexed calls but 0 matches for the default query. Seed a demo karigar with real history so the memory brief is visibly non-empty.
4. Telephony is mock in the demo. Say "mock for demo, Asterisk for production".
5. Failure handling: ASR errors, unknown language, wrong dates.

---

## 4. Market-user view (a jeweller)

- Lead with the problem (disputes, missed weddings), then the proof. Not "AES-256-GCM".
- Show the karigar side in Telugu or Hindi.
- Count the taps for one gold handover. Under 5 is a good claim.
- Edit an old ledger entry and show it flagged. It is the most visual proof of trust.
- State the business model: first month free, always free for karigars.

---

## 5. Recommended video structure (about 5 minutes)

1. 0:00-0:30: human problem (one disputed weight, one missed wedding)
2. 0:30-1:30: ledger demo (give, receive, wastage fail, tamper flag)
3. 1:30-2:30: voice agent with seeded history, memory brief on screen
4. 2:30-3:30: WhatsApp update, PDF, 9 AM briefing
5. 3:30-4:30: architecture, auth, tests, retries, signed webhook
6. 4:30-5:00: honest limits and next steps (mock telephony, token expiry)

Never show `.env`, the audit JSON or real phone numbers on screen.

---

## 6. Priority checklist

1. [ ] Add auth to the open routers (critical), then re-probe with `curl`
2. [ ] Make the `LYZR_API_KEY` test environment-independent, and fix the README test count
3. [ ] Seed one demo karigar with call history
4. [ ] Unify the opening story (landing page and README)
5. [ ] Rename or explain the "copy" folder
6. [ ] Click through all ~25 routes, including a phone-width window
7. [ ] Gitignore runtime data files
