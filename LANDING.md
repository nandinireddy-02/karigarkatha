# KarigarKhata – Landing page facts (from idea submission + pitch deck)

Use ONLY these facts. Do not invent numbers, customers, testimonials or prices.

## Hero
- Name: KarigarKhata
- Tagline: Fair Gold Tracking for Jewellers and Karigars
- Promise: A shared gold account between a jeweller and each karigar. Every gram is weighed by machine and confirmed by both sides.

## Problem
- Jewellers give gold to karigars by weight and get finished pieces back, but the only record is a notebook or slip that one side controls.
- Wastage (normal loss while making jewellery) is agreed verbally.
- Deadlines are chased by phone; accounts are settled at month end.
- One karigar often works for several jewellers at once, so mistakes multiply.
- Result: unexplained gold losses, disputes, missed wedding dates, karigars waiting weeks to be paid.
- The karigar has less power, so when numbers don't match, he usually loses.

## Solution: three parts
1. Counter box (hardware), one per shop: connects to the shop's existing precision scale, reads the weight directly, takes the karigar's thumbprint and prints a slip.
2. Shared gold ledger (software): a record that cannot be edited, visible to both jeweller and karigar. Corrections are new entries both can see; each entry is linked to the previous one by a hash, so any change shows up.
3. AI agent: follows up on deadlines, checks wastage, and drafts monthly settlements for both sides to approve. It never pays or settles a dispute on its own.
- The karigar never installs an app. He confirms with his thumb at the counter and checks his balance on WhatsApp, SMS or a voice call, in his own language.

## Users
- Shop owner & counter staff: hand out gold, receive pieces, approve settlements → know where every gram is, fewer disputes, orders on time.
- Karigar: confirms each handover with his thumbprint, replies by WhatsApp/SMS/voice in his language → sees his own gold account, gets paid faster, builds a verified work record.
- Customer (optional): order updates on WhatsApp → knows whether a wedding order is on time.

## How it works (one job)
1. Gold goes out: gold placed on the scale, weight read automatically. Owner picks karigar, order, purity, agreed wastage, due date. Karigar confirms with thumb; slip prints; receipt on his phone in his language.
2. Work in progress: AI agent sends reminders; karigar can reply with a voice note like "2 more days"; agent warns the owner if a wedding date is at risk.
3. Piece comes back: finished piece and leftover scrap weighed; karigar confirms with thumb again.
4. Automatic check: gold given vs gold returned vs allowed wastage; extra loss flagged to both sides.
5. Month-end settlement: agent drafts statement (gold balance, labour charges, money due). Both approve before any payment.

Example (gold account works like a bank account in grams): 50 g of 22K with 2% agreed wastage → up to 1 g loss allowed.
| Step | Weight (g) | Karigar's balance (g) |
|---|---|---|
| Gold given | 50.000 | 50.000 |
| Necklace returned | 48.200 | 1.800 |
| Scrap returned | 0.900 | 0.900 |
| Allowed wastage (2%) | up to 1.000 | 0 (order closed) |
Real loss 0.900 g < 1.000 g limit → closes cleanly. If only 48.500 g came back in total, loss = 1.500 g, 0.500 g over → both sides see the same flag and agree a fix at settlement.

## Hardware: the counter box (our edge)
One box per shop, connects to the precision scale the jeweller already owns. Estimated ₹4,000–6,500 per shop.
| Part | What it does | Approx. ₹ |
|---|---|---|
| Existing precision scale | Weighs the gold; many models have an RS232 or USB data port | Already owned |
| ESP32 microcontroller | The brain: reads the scale, controls other parts, Wi-Fi | 400–700 |
| RS232-to-TTL converter (MAX3232) | Lets the ESP32 read the scale's data port | 100–200 |
| Fingerprint sensor (R307) | Karigar's thumbprint is his signature on each handover | 800–1,200 |
| 58 mm thermal printer | Prints a paper slip for the karigar | 2,000–3,500 |
| Small OLED display + 2 buttons | Shows weight and status, Confirm / Cancel | 200–400 |
| Enclosure, power adapter, wiring | Housing and power | 300–500 |
(Rough estimates.)
Why it's an edge: no typing (weights from the scale, no quiet edits) · proof both sides accept (thumbprint works even for karigars who rarely use phones; prints matched on the sensor, images never leave the shop) · low cost (one box per shop, reuses existing scale) · familiar (printed slip keeps the paper habit) · works offline (stores records, syncs when internet returns).
Backup: scale without data port → weight typed on a tablet, still confirmed by thumbprint or OTP.

## Any phone, any language
| Karigar has | Receipts & reminders | How he replies |
|---|---|---|
| Smartphone with WhatsApp | WhatsApp message with buttons and voice notes | Tap a button or send a voice note |
| Basic phone, can read | SMS in his language | Reply 1 = OK, 2 = need more days, or missed call |
| Basic phone, prefers to listen | Automated voice call in his language | Press 1 or 2, or speak |
| No phone | Printed slip; balance on the counter box display | Thumbprint at the counter |
- Each person picks their language once. Messages, calls, slip and display all in that language.
- Voice in, voice out: understands mixed speech (e.g. Hindi with English words).
- Owner and karigar can speak different languages (e.g. Gujarati jeweller, Bengali karigar); the agent translates.
- Weights always shown as digits (48.200 g) in every language. Slip printed as an image, so any Indian script prints.

## What makes us different
Existing jewellery software such as TallyPrime and Online Munim already tracks karigar job work, but only the jeweller enters and sees the record.
| | Existing jewellery software | KarigarKhata |
|---|---|---|
| Who enters the weight | Staff type it in | The scale sends it automatically |
| Who sees the record | Jeweller only | Jeweller and karigar |
| Karigar's confirmation | None, or a signature on paper | Thumbprint on every handover |
| Follow-ups | Phone calls | AI agent on WhatsApp, voice in his own language |
| Settlement | Jeweller's own calculation | Drafted by the agent, approved by both |

## Business model
- Jeweller subscription: small monthly fee per shop + one-time cost for the counter box (price to be tested in the field — show "Pricing on request", no numbers).
- Free for karigars. Verified work record (jobs done, on-time delivery, average wastage) can bring bigger work and, with consent, access to loans.
- Partners later: refiners (scrap recovery tracking) and lenders (with karigar's consent).

## Market
- The unorganised sector holds about 62% of India's jewellery market.
- Only 15–20% of manufacturing units are organised (World Gold Council).
- Large players increasingly work only with organised manufacturers (World Gold Council) → a verified record helps karigars.

## Impact
- Fewer gold disputes and losses for jewellers.
- Karigars paid on time and treated fairly.
- Wedding orders delivered on time.
- Small jewellers can show the same transparency as big chains.

## Tech stack (for a small "Built with" strip)
ESP32 (Arduino/MicroPython) · React + TypeScript · FastAPI or Node.js backend with PostgreSQL/Firebase · WhatsApp Cloud API, SMS gateway, IVR voice calls · Indian-language speech-to-text, text-to-speech and translation (e.g. Bhashini) · LLM-based agent with tools for reminders, wastage checks and settlement drafts.

## Challenges we considered (optional FAQ section)
- Karigars not comfortable with smartphones → no app: thumbprint, WhatsApp, SMS, voice, paper slip.
- No WhatsApp / no phone → SMS or voice call; slip and counter display show balance.
- Different languages → each in own language, agent translates, weights stay digits.
- Messages ignored → confirmation happens in person at the counter; messages are only receipts/reminders.
- Device per karigar is costly → one box per shop, shared by all karigars.
- Milligram accuracy → read directly from the precision scale, never typed.
- Fairness → karigar sees his full account; nothing settled without his approval.
- Poor internet → box stores records offline and syncs later.
