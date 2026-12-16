# Issue 56 — CD32 Rev 3 pad-to-LINE integrity

**Status:** Open; implementation under review in draft PR #57  
**Issue:** [#56 — Trace error on CD32 Rev 3](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56)  
**Working branch:** `fix/issue-56-pad-line-integrity`  
**Related PR:** [#57 — Add pad-to-line integrity validation](https://github.com/MrClump/Amiga-PCB-Workbench/pull/57)

## Scope

Issue 56 concerns pad selection and trace highlighting on **CD32 Rev 3**. The original report was that selecting U2 pin 15 or C2B pin 2 (POS) did not highlight a trace, while selecting via #4063 highlighted the trace and both pads.

This investigation and implementation concern CD32 pad-to-LINE data consistency and viewer navigation. They are not an A500 Rev. 5 investigation.

## Findings

### Reported pads

The cross-index audit identified these records:

| Item | SVG/pad ID | FULL_SET assignment | LINE target reference |
|---|---|---|---|
| U2 pin 15 | `click_TOP_5408` | `LINE0` | `LINE299.topPadTargets` |
| C2B pin 2 (POS) | `click_TOP_5624` | `LINE0` | `LINE299.topPadTargets` |
| Via #4063 | `click_TOP_4063` | `LINE299` | `LINE299` (consistent) |

### Root cause

The CD32 adapter treats `LINE0` as a null-copper sentinel and gives each such pad an individually isolated viewer endpoint (`NULL_PAD:<pad-id>`). The source LINE geometry, however, retains its original `PAD_TOP`/`PAD_BOT` target arrays.

The viewer therefore has two inconsistent representations for the affected pads:
- Pad selection follows the adapter's `FULL_SET._LINE`-derived `traceId`.
- Copper and via selection follows the LINE geometry pad-target arrays.

For U2 pin 15 and C2B pin 2, those representations disagree. Selecting the pad follows its isolated LINE0 endpoint, while selecting via #4063 follows LINE299, whose target array includes both pads.

This is a source-data cross-index inconsistency carried into the board package, rather than evidence of a generic rendering defect. A pad-target reference alone does not prove physical electrical continuity.

## Cross-board audit

The audit compared each pad's `FULL_SET._LINE` assignment with the LINE records' `PAD_TOP`/`PAD_BOT` target arrays.

| Board | Mismatched target references | Interpretation recorded by the audit |
|---|---:|---|
| A500 Rev 8A | 0 | No mismatches found |
| A600 Rev 2A | 959 | Documented LINE1/LINE129 ground alias; adapter combines the alias |
| A1200 Rev 1D.1 | 2 | Two TP1 records assigned LINE1 but listed in LINE166 targets; source-specific review remains necessary |
| CD32 Rev 3 | 170 | LINE0-assigned pads also listed in non-LINE0 LINE target arrays |
| CD32 Rev 4.1 | 38 | Same LINE0/non-LINE0 target-reference pattern |

The A600 alias must not be treated as 959 errors. The two A1200 TP1 cases are separate and were not used to justify a global connectivity change.

## Implementation recorded in PR #57

The draft PR describes the following approach:

- For CD32 Rev 3, identify LINE0 pads listed in exactly one non-LINE0 LINE pad-target array whose line contains copper geometry.
- Use that unique target reference for viewer highlighting/navigation, while retaining the original FULL_SET assignment as `sourceTraceId`.
- Display a source-assignment conflict warning. The target reference is not presented as proof of physical continuity.
- Keep the remaining 85 LINE0 pads individually isolated.
- Add browser regression coverage for U2 pin 15 and C2B pin 2 highlighting LINE299.
- Add build-time cross-index integrity diagnostics, including A600 alias handling and separate reporting of the A1200 TP1 discrepancies.

The PR states that source pad assignments, trace geometry and imported connectivity records are not rewritten. The change is limited to the CD32 Rev 3 adapter's viewer-facing association and shared integrity diagnostics.

**Review status at this note:** PR #57 is open and marked draft. Do not describe the change as merged or released.

## Manual validation

The latest issue comment contains a 50-case manual pad/trace navigation checklist: 25 cases for CD32 Rev 3 and 25 for CD32 Rev 4.1.

- The original U2 pin 15 / C2B pin 2 case is reported as confirmed fixed.
- Of the additional 50 cases, **1 is checked** in the issue checklist: CD32 Rev 3 XR1 pin 2 (POS), `click_BOT_10627`, expected `LINE184`.
- **49 additional cases remain unchecked** in that checklist.

These are viewer navigation/highlighting checks only. They do not verify physical electrical continuity. Results should be recorded against the checklist in [the latest Issue 56 comment](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56#issuecomment-7761557238); do not mark untested cases complete or infer connectivity from highlighting.

## Guardrails

1. Do not globally merge pad assignments based only on geometry membership.
2. Do not rewrite source `FULL_SET._LINE` values or LINE target arrays to make the viewer agree.
3. Preserve LINE0's null-copper isolation semantics; only the narrowly defined, unique target-reference case is used for CD32 Rev 3 viewer navigation in the proposed PR.
4. Keep source conflicts visible in QA and in the viewer; do not imply that a display association establishes physical continuity.
5. Treat the A600 alias and A1200 TP1 discrepancies according to their own source conventions and evidence.

## Handover

The immediate work remaining is to review and validate PR #57, complete the outstanding manual checklist cases, and record any failures with board, component/pin, pad ID and observed behaviour. Keep all changes on `fix/issue-56-pad-line-integrity` until the PR is ready for review and merge.

## Source trail

- [Issue #56](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56) — original report and investigation comments.
- [Cross-board audit comment](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56#issuecomment-7761074789) — mismatch counts and root-cause analysis.
- [PR status comment](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56#issuecomment-7761208820) — draft implementation handover.
- [Manual validation checklist](https://github.com/MrClump/Amiga-PCB-Workbench/issues/56#issuecomment-7761557238) — 50 additional cases and current tick state.
- [PR #57](https://github.com/MrClump/Amiga-PCB-Workbench/pull/57) — implementation and test changes under review.
