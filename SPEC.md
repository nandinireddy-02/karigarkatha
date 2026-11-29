# KarigarKhata – App Spec (screens & flows)

KarigarKhata is a shared gold ledger between a jeweller and each karigar.
Gold handed out and returned is weighed by machine (counter box reading the shop's scale)
and confirmed by the karigar's thumbprint. An AI agent sends reminders, checks wastage and
drafts month-end settlements that BOTH sides must approve.

Only the jeweller (owner / counter staff) uses this app. The karigar never installs an app:
he uses his thumb at the counter box and gets receipts on WhatsApp, SMS or voice call in his language.

## Workflow loop
1. Setup (once per shop) → 2. Gold goes out → 3. Work in progress → 4. Piece comes back → automatic check
   - loss within limit → job closed → next job (back to 2)
   - loss over limit → extra loss flagged → added to month-end statement
5. Month-end settlement (both approve) closes the month.
6. Karigar side runs alongside every step (slip, WhatsApp, SMS, voice, counter display).

## Navigation (owner app)
Bottom tabs: **Home** (2.1) · **Orders** (3.1 → 3.2 → 3.3) · **Karigars** (5.1 → 5.2 → 5.3, + 1.4 Add karigar) · **Settle** (5.4 → 5.5)

Screen ids below (e.g. 2.3 = Flow 2, step 3) should be used in route / widget names.

---

## Flow 1 · Owner setup & adding a karigar
| # | Screen | Purpose | On screen | Action → next |
|---|---|---|---|---|
| 1.1 | Login | Owner signs in | Logo + name, tagline, mobile number field, OTP field, "Verify & continue" | → 1.2 |
| 1.2 | Choose language | App language | Note (karigar picks his own later); language list in native script (Gujarati, Hindi, Bengali, Tamil, English, more); selected item ticked; "Continue" | → 1.3 |
| 1.3 | Connect counter box | Pair box + scale | Shop name; counter box card (status chip Connected / Not found, box ID); scale card (status chip Reading, data port detected, live weight 0.000 g, "place a test weight"); fallback note: no data port → manual entry + thumb/OTP; "Finish setup" | → Home 2.1 |
| 1.4 | Add karigar | Open a gold account | Name; phone (or family/helper number); his language; reach him by (WhatsApp / SMS / Voice call / No phone); "Enrol thumbprint" panel (thumb on box 3 times, print stays on box); "Save karigar" | → 5.1, account opens at 0.000 g |

## Flow 2 · Gold goes out (every new job)
| # | Screen | Purpose | On screen | Action → next |
|---|---|---|---|---|
| 2.1 | Home | Daily start | Greeting + "Box online" chip; hero card: total gold out with karigars (g), number of karigars, open orders; two big buttons Issue gold / Receive piece; "Needs attention" alert cards (order at risk, extra loss flagged, settlements to approve); bottom tabs | Issue → 2.2, Receive → 4.1 |
| 2.2 | Issue gold 1/3: who & order | Pick karigar + order | Karigar search; karigar cards (initials avatar, name, balance, language); selected highlighted; order list (no., item, customer wedding date); "+ New order"; "Next" | → 2.3 |
| 2.3 | Issue gold 2/3: terms | Agree terms | Purity pills 24K/22K/18K/14K; wastage %; labour charge ₹/g; due date; info note (due date vs wedding date, reminders start date); "Send to counter box" | → 2.4 |
| 2.4 | Issue gold 3/3: weigh & thumb | Capture weight + proof | "Place gold on the scale"; LIVE scale reading (big digits, 3 decimals) + "Stable reading"; allowed wastage (g) + new balance; "Waiting for [karigar]'s thumb" panel; fallback "Enter weight manually" | thumb matched → 2.5 |
| 2.5 | Gold issued | Confirm | Success tick; weight, karigar, order, purity; confirmed by thumb + time; slip printed; receipt sent (channel + language); new balance; ledger entry no. "cannot be edited"; Done / Issue more gold | → 2.1 |

## Flow 3 · Work in progress (AI follow-up)
| # | Screen | Purpose | On screen | Action → next |
|---|---|---|---|---|
| 3.1 | Orders list | All open jobs | Filter chips All / At risk / Due soon; order cards (no., item, karigar, due, wedding date) with status label At risk / On time / Due in N days / Returned; at-risk cards tinted red | → 3.2 |
| 3.2 | Order detail + timeline | Job history | Summary (gold given, purity, due); timeline: gold issued (thumb), reminder sent (channel, language), karigar voice note (duration, transcript + "translated from …"), agent updated expected date, warning if no buffer before wedding; "See what to do" | → 3.3 |
| 3.3 | Order at risk | Decide next move | Red alert panel (new date vs wedding vs pickup); "Agent suggests": ask to finish earlier / call karigar / accept new date & tell customer; note: agent only sends what owner chooses, never changes payment or terms; main action button | → message to karigar or 3.4 |
| 3.4 | Customer update (optional) | Inform customer | Customer WhatsApp preview: in progress + expected date; "Your necklace is ready"; quick replies | end |

## Flow 4 · Piece comes back + automatic check
| # | Screen | Purpose | On screen | Action → next |
|---|---|---|---|---|
| 4.1 | Receive 1/3: pick job | Which job returns | Karigar field; his open jobs (no., item, purity, given, wastage %, due); selected highlighted; "Weigh returned piece" | → 4.2 |
| 4.2 | Receive 2/3: weigh piece | Finished piece | LIVE reading + stable; running calc: given, piece, still with karigar; "Save & weigh scrap" | → 4.3 |
| 4.3 | Receive 3/3: scrap + thumb | Scrap + proof | LIVE reading; thumb panel "[karigar], confirm with your thumb" showing piece + scrap; Cancel | → 4.4a or 4.4b |
| 4.4a | Result: clean | Close job | Green panel "Order closed cleanly"; given, piece+scrap, real loss, allowed; bar "% of limit used"; job balance 0.000 g; slip + receipt sent; Done | → 2.1 |
| 4.4b | Result: flagged | Extra loss | Red panel "Extra loss: X g", flagged to both; numbers; AI wastage check (his average on similar jobs vs this job); "Add to month-end settlement", "Add a note for [karigar]" | → Flow 5 |

**Check rule:** real loss = given − (piece + scrap). allowed = given × wastage%.
loss ≤ allowed → 4.4a, else 4.4b with extra = loss − allowed.
Example: 50.000 g, 2% → allowed 1.000. Piece 48.200 + scrap 0.900 → loss 0.900 → clean.
If only 48.500 returned → loss 1.500 → 0.500 over → flagged.

## Flow 5 · Karigar account & month-end settlement
| # | Screen | Purpose | On screen | Action → next |
|---|---|---|---|---|
| 5.1 | Karigars list | Balances | Search; cards: avatar, name, open jobs, channel, flag count, balance (g); "+ Add karigar" | → 5.2 / 1.4 |
| 5.2 | Gold account (ledger) | Every gram | Balance card "Gold with him" + chip "Shared · he sees this too"; entries newest first: type (gold out / piece in / scrap in / wastage allowed / correction), order, date, proof (thumb / auto check), entry no., ± g; correction entries highlighted; note "never edited, hash-linked"; buttons Work record / Settle month | → 5.3 / 5.4 |
| 5.3 | Work record | Proof of reliability | "Verified by KarigarKhata" + period; 4 tiles: jobs done, on-time %, avg wastage %, flags; chart wastage per job vs agreed (over-limit in red); consent note (bigger work / loans) | back |
| 5.4 | Month-end draft | Agent draft | Chip "Draft by AI agent · needs approval"; Gold block (opening, given, returned + allowed wastage, still with him); Money block (labour, extra-loss adjustment, total due); "sent to karigar in his language"; Approve / Raise a question | → 5.5 |
| 5.5 | Approved & paid | Track | Steps: You approved → karigar approved (channel, time) → Payment waiting; amount due; note: owner pays by usual method, agent never pays; "Mark as paid" | → receipt to karigar |

## Flow 6 · Karigar side (no app) — shown in-app as a "Karigar view" preview
| # | Channel | When | Content | Reply |
|---|---|---|---|---|
| 6.1 | WhatsApp receipt | After each thumb | Receipt, weight, purity, due, balance; buttons Check my balance / Something is wrong | tap |
| 6.2 | WhatsApp reminder | Before due date | Reminder + On time / Need more days; voice note; agent confirms new date | tap / voice |
| 6.3 | SMS | Basic phone | Receipt text; "reply 1 = OK, 2 = need more days"; thank-you | 1 / 2 / missed call |
| 6.4 | Voice call | Prefers listening | Call screen; spoken statement; "press 1 approve, 2 question" | keypad / speak |
| 6.5 | Counter box display | Every handover | Name, order, live weight, balance, "Thumb OK, printing"; Confirm / Cancel | thumb |
| 6.6 | Printed slip | Every handover | Shop, date/time, karigar, order, purity, gold given/returned, wastage %, due, balance, thumb ✓ + entry no., in his language | keeps paper |

## Rules (every screen)
- Weights come from the scale (simulated for now); manual entry only as fallback. Always 3 decimals, digits in every language.
- Every handover needs the karigar's thumb (or OTP fallback) before saving.
- Ledger is append-only. Corrections are new entries. Each entry stores hash(previous hash + entry data).
- AI agent drafts, reminds, flags. It never pays, changes terms or settles disputes.
- Box works offline and syncs later → "Box offline · will sync" state on Home.

## Demo data (keep numbers consistent everywhere)
- Suresh Das · Bengali · WhatsApp · #A-118 Necklace 22K 32.400 g (due 30 Nov, wedding 2 Dec, AT RISK) + correction +0.050 g → balance 32.450 g before new issue. New job #A-121 Bridal necklace 22K, 2%, due 10 Dec, wedding 14 Dec: 50.000 out → 48.200 piece + 0.900 scrap → clean.
- Ramesh M. · Hindi · SMS · #A-115 Earrings 18.450 g due 1 Dec; #A-104 Ring due 6 Dec.
- Anil P. · Voice call · #A-109 Bangles (pair) returned, flagged 0.500 g over → balance 0.500 g.
- Kalu B. · No phone (slip only) · #A-130 25.300 g due 15 Dec.
- Totals on Home are computed from the data, never hard-coded.
- Unknown money values show as placeholders (₹ —) until set in the app.
