# Design

**Brand feel:** paper, ink, stamp. A decision here is a slip of paper someone had to write on before they could stamp it.
**Direction:** each approval decision is a receipt-like slip (notched perforation, torn bottom edge) with the reason written in serif on ruled lines and a rubber stamp for the outcome. The trail is a ledger: dated sections, ruled entries, a receipt-style total with one tally mark per decision.

## References (Dribbble, Nov 13 2026; inspiration for shape and tone, nothing copied)
- Tanya Grischkevitch, "Daily UI 017 – Purchase Receipt": https://dribbble.com/shots/25393146-Daily-UI-017-Purchase-Receipt — the notched slip, dashed perforation, total block.
- Jakub, "Audit Log" (search "audit log timeline"): dated groups down a left margin.
- The rubber stamp is our own addition: it is the product's one idea (no stamp without a written reason).

## Tokens
All in `static/ui/src/shared/ui.css` (`--desk`, `--paper`, `--ink`, `--ink-soft`, `--rule`, `--stamp-yes`, `--stamp-no`, `--owed`, `--owed-wash`, plus `--serif`, `--mono`, `--sans`), with light and dark values. CLAUDE.md points here; never copy values elsewhere. System font stacks only: no font downloads, no egress.

## Colour discipline
- About 90% desk, paper and ink.
- **Green and red exist only as stamp ink** (the stamp, the two stamp buttons, an invalid ruled line). Never as fills, never for links.
- **Amber means "Reason owed" and nothing else.**
- Primary non-stamp actions are solid ink; secondary are ink outline.
- Never two stamp colours in one slip.

## Type
| Use | Font | Size / line |
|---|---|---|
| Reason, on a slip | serif | 18 / 28 |
| Reason, in the ledger | serif | 16 / 24 |
| Page title | serif 400 | 32 / 40 |
| Total figure | mono 600 | 56 / 56 |
| Names, body | sans | 14 / 20 |
| Dates, keys, captions, tags | mono, uppercase captions tracked | 11–13 / 16 |
| Stamp | sans 800, tracked 0.14em | 13 / 20 |
Mono is for data (keys, dates, counts, captions) only; never for a reason.

## Spacing (4px base)
- Slip: head 16/20, body 12/20, 24 between slips, 24 from writing lines to stamp buttons, 8 between buttons, caption → lines 8, lines → error 4.
- Trail: 32 between sections, 24 between days, 14 row padding, 16 column gap.
- Radius 10 on paper, 4 on stamps, buttons and inputs. No shadows, no gradients except the ruled lines and the torn edge.

## Components
- **Slip**: head (name · date and time in mono) → perforation with side notches → body → stamp bottom-right, rotated −6°. States: written, blank (deciding), reason owed (hatched, amber tag), reason owed by the viewer (writing lines + Save reason).
- **Writing lines**: a textarea drawn as ruled paper. States: idle, focused (ink lines), invalid (red lines + error), disabled.
- **Stamp buttons**: Approve (green outline), Decline (red outline); tilt on hover. They stay enabled; pressing one with no reason shows the error and focuses the lines.
- **Stamp**: lands with a short thunk when a decision is made (not under reduced motion).
- **Total**: `14/16` in mono, caption, tally of ticks (inked = reason recorded, hollow amber = owed; a bar above 72 decisions), owed link that filters the ledger.
- **Segments**: All / Approved / Declined.
- **Ledger entry**: key · small stamp · reason in serif · approver · time; dashed rule between entries, solid ink rule above each day.

## Do / don't
- Do keep the slip the only "card". Everything else sits straight on the desk.
- Do show every state: loading bars, empty, error, done.
- Don't add taglines, helper text or secondary labels.
- Don't use icons, avatars, shadows or blue.
- Don't make it look like Jira; it should look like paper lying on Jira.
