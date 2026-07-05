# Add proper focus management to the debrief dialogs

## Objective

Make the debrief overlays behave like real modal dialogs for keyboard and screen-reader
users: focus moves in on open, stays trapped, Escape closes, and focus returns to the
trigger on close.

## Rationale

`ui/components/Debrief/DebriefView.tsx` (~lines 32–42) and
`ui/components/Debrief/RemoteDebrief.tsx` (~lines 38–48) render `role="dialog"` with an
`aria-label` but nothing else dialog-like: no `aria-modal="true"`, no initial focus, no
focus trap, no Escape handling, no focus restoration. A keyboard user can Tab straight
through the dialog into the (visually hidden, z-index-buried) monitor behind it, and a
screen-reader user gets no signal that the rest of the page is inert. The debrief is the
educational payoff of every scenario run — it should be fully operable.

## Proposed solution

Implement one small `useModalDialog` hook (or adopt the native `<dialog>` element, which
provides focus trapping and Escape for free and is well-supported in the browsers this app
targets) and apply it to both debrief surfaces. Native `<dialog>` with `showModal()` is the
preferred approach: less code, correct semantics, built-in `::backdrop`.

## Implementation steps

1. Read both debrief components and their open/close state plumbing
   (`SimulationView.tsx`, `TraineeView.tsx`, `TrainerView.tsx` control visibility).
2. Convert the outer overlay `<div role="dialog">` in `DebriefView` and `RemoteDebrief` to
   `<dialog>` driven by `showModal()`/`close()` from an effect on the `open` prop; keep
   existing styling (adjust for `::backdrop`). Ensure `aria-label` is preserved and add
   initial focus on the dialog heading (`tabIndex={-1}` + `.focus()`).
3. Wire `cancel`/`close` events back to the existing dismiss callbacks so Escape follows
   the same "dismissed" state path as the close button (important: the debrief has
   re-openable dismissal state in all three views).
4. Restore focus to the previously focused element on close (native `<dialog>` does this
   automatically; verify).
5. If `MonitorSettings` or other overlays share the same pattern, apply the same treatment
   (survey `ui/components/` for other `role="dialog"`/overlay usages and list them in the
   PR).
6. Tests: an E2E assertion in `e2e/solo.spec.ts` — open debrief, press Tab several times
   and assert focus stays within the dialog; press Escape and assert the debrief closes
   and can be reopened.

## Affected files/components

- `ui/components/Debrief/DebriefView.tsx`
- `ui/components/Debrief/RemoteDebrief.tsx`
- Possibly `ui/components/Toolbar/MonitorSettings.tsx` and other overlays found in step 5
- `ui/index.css` (dialog/backdrop styles)
- `e2e/solo.spec.ts`

## Acceptance criteria

- Tab/Shift-Tab cycle within the open debrief; nothing behind it is focusable.
- Escape closes the debrief and the existing "reopen debrief" affordance still works.
- Focus lands on the dialog heading on open and returns to the triggering control on
  close.
- Screen readers announce the dialog (aria-modal semantics via `<dialog>`).

## Complexity estimate

**S** — two components sharing one mechanism, no data-flow changes; under a day.

## Risks / dependencies

- `<dialog>` interacts with the existing z-index/overlay CSS — verify the monitor freeze
  frame behind the debrief still renders as designed.
- Coordinate with `unify-debrief-views.md` if that lands first (the shared `DebriefLayout`
  would be the single place to implement this — doing both together saves work).
