# KarigarKhata – Design Guide (premium, professional)

Look: "Ledger green & gold" — calm, trustworthy, banking-grade. Deep green for trust and actions,
gold only as an accent (weights, highlights), red only for real problems. Lots of white space,
large confident numbers, no clutter, no emoji, no gradients-for-decoration.

## Colour tokens
| Token | Hex | Use |
|---|---|---|
| primary | #14532D | main buttons, selected states, hero card |
| primaryDark | #0B3B20 | pressed state, chips on hero |
| primaryTint | #F1F7F3 | selected card background (border 2px primary) |
| gold | #A16207 | step labels, accent icons, thumb panel border |
| goldBright | #F5C451 | live weight digits on dark panel |
| goldTint | #FEF7E6 | thumb / warning panels (border #F2D9A0, text #7A4A06) |
| ink | #16211C | text, dark scale panel background |
| muted | #55605A | secondary text |
| line | #E4E7E2 | card borders, dividers |
| ground | #EEF0EC | app background behind cards |
| surface | #FFFFFF | cards |
| success | #067647 | ok text/icons (tint #DCFAE6) |
| danger | #B42318 | flags, at-risk (tint #FEF3F2, border #FECDCA) |
| liveGreen | #7ED4A0 | "● Stable reading" on dark panel |

Dark theme is optional later; build light first.

## Typography (google_fonts)
- Headings: **Space Grotesk** 600–700 (screen titles 20–24, big numbers 26–44).
- Body/UI: **Inter** 400–600 (14–15 body, 12–13 labels).
- Indian scripts: Noto Sans Devanagari / Bengali / Gujarati / Tamil as fallbacks.
- ALL weights and money use tabular figures (FontFeature.tabularFigures()) and always 3 decimals + " g".

## Shape & spacing
- 8-pt grid. Screen padding 18–20. Gaps 10–12 between cards.
- Radius: cards 14, buttons 12, hero/panels 16, chips full pill.
- Cards: white, 1px border #E4E7E2, no heavy shadows (max: very soft 0 2 8 rgba(0,0,0,.04)).
- Touch targets ≥ 48.

## Core components (build once, reuse)
- **PrimaryButton** (filled green, white 15/600) and **SecondaryButton** (white, 1.5px green border).
- **StatusChip**: Connected/On time (green tint), Due soon (gold tint), At risk/Flagged (red tint), Returned (grey).
- **KarigarCard**: initials avatar (36, green when selected), name, sub-line, balance right-aligned.
- **OrderCard**: order no. + item bold, status label right, sub-line karigar · due · wedding.
- **AlertCard**: tinted by severity, bold one-line title, one-line cause.
- **SummaryRows**: label left (muted), value right (bold); total separated by a divider.
- **LiveScalePanel**: dark ink panel, label "LIVE FROM SCALE", huge gold digits (44, tabular) that animate (count/roll) to the new value, "● Stable reading" in liveGreen once stable for ~1s.
- **ThumbPanel**: dashed gold border on goldTint, fingerprint icon 44; states: waiting (soft pulse animation), scanning, matched (turns green with check), failed (red, "Try again").
- **StepHeader**: back arrow + "Issue gold · 2 of 3" + thin progress bar.
- **LedgerRow**: type bold, small muted meta (date · proof · #entry), signed grams right (green for returns).
- **TimelineItem**: left rail line, time + actor (AI agent / karigar) small muted, event text.
- **BottomNav**: Home · Orders · Karigars · Settle (outlined icons, active green with label).

## Motion (subtle = premium)
- Page transitions: shared-axis / fade-through, 250–300 ms.
- Weight digits animate to new values; stable dot fades in.
- Thumb matched: check-mark draw animation + light haptic.
- Success screens (2.5, 4.4a): scale-in tick. Flagged (4.4b): gentle shake once on the panel.
- Loss bar in 4.4a animates from 0 to its % of limit.
- Lists: staggered fade-in. Loading: skeleton shimmer, never spinners alone.

## Screen notes from the design canvas
- 2.1 Home: green hero card (total gold out, big 30 digits) → two equal buttons → "Needs attention" list.
- 2.4 / 4.2 / 4.3: dark LiveScalePanel is the focal point; summary card under it; ThumbPanel below.
- 2.5 / 4.4a: centred success badge, then a summary card, ledger entry note small and muted.
- 4.4b: red panel with warning icon, numbers card, grey "AI wastage check" card, then two buttons.
- 5.2: green balance card with "Shared · he sees this too" chip, then a single bordered list of ledger rows; correction row tinted goldTint.
- 5.4: gold "Draft by AI agent" chip, Gold card and Money card, sticky Approve button.
- 5.5: vertical 3-step status (approved ✓, approved ✓, payment pending ring).
- Flow 6 previews: WhatsApp look (header #075E54, chat background #ECE5DD, white bubbles, own bubble #DCF8C6); SMS plain grey bubbles; voice call dark screen with keypad; counter box = dark device with black OLED (cyan monospace text) + receipt-style slip (monospace, dashed separators).
