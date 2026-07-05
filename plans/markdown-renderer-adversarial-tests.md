# Add adversarial tests + a guard comment to the debrief markdown renderer

## Objective

Convert the debrief markdown renderer's implicit XSS-safety invariant into an enforced,
regression-tested one, before any future feature (links, images, raw HTML) silently
reintroduces script injection into the two `dangerouslySetInnerHTML` sinks.

## Rationale

The app's only `dangerouslySetInnerHTML` usages are `ui/components/Debrief/DebriefView.tsx`
(~line 152) and `ui/components/Debrief/RemoteDebrief.tsx` (~line 148), both fed by the
hand-rolled `renderDebriefMarkdown` in `ui/components/Debrief/markdown.ts`. Review confirmed
it is currently safe: it entity-escapes `& < > " '` *first* (~lines 13–20) and only then
wraps content in a fixed allow-list of tags (~lines 82–91), and it supports no link syntax,
so there is no `javascript:` URI vector.

But this safety is structural luck, not an enforced property: there are no tests feeding it
hostile input, and the debrief body flows from scenario files through the server to remote
clients (`scenario_metadata`), so the trust boundary is "anyone who can get a scenario file
loaded". One PR adding `[link](url)` support without a sanitizer turns both sinks into
stored XSS. Cheap insurance now.

## Proposed solution

Add an adversarial section to the existing `markdown.test.ts`, plus a prominent comment in
`markdown.ts` stating the invariant ("escape-first, fixed tag allow-list, no URL-bearing
syntax — do not add links/images/raw HTML without introducing a real sanitizer") and
pointing at the test file.

## Implementation steps

1. Read `ui/components/Debrief/markdown.ts` and its existing test file.
2. Add test cases asserting the rendered output contains no executable vector for:
   - `<script>alert(1)</script>` (escaped, not stripped-and-lost);
   - `<img src=x onerror=alert(1)>`;
   - `[click](javascript:alert(1))` (renders as literal text — no anchor);
   - `**bold <script>** nested` and unbalanced `**`/backticks;
   - heading/list lines containing `<iframe>`;
   - entity-bypass attempts (`&lt;script&gt;`, `&#60;script&#62;` should not double-decode).
   Assert on the invariant (output contains no `<script`, no `on*=` attribute, no
   `javascript:` in an href) rather than exact markup where possible, so legitimate
   renderer changes don't churn the tests.
3. Add the invariant comment block at the top of `markdown.ts`.
4. Confirm the tests run under the existing node Vitest environment (pure string function —
   no DOM needed).

## Affected files/components

- `ui/components/Debrief/markdown.ts` (comment only)
- `ui/components/Debrief/markdown.test.ts` (new cases)

## Acceptance criteria

- All listed adversarial inputs have assertions and pass against the current
  implementation.
- The invariant comment exists and names the test file.
- No production code changes (if a test *fails*, that's a real vulnerability — escalate it
  rather than adjusting the test).

## Complexity estimate

**S** — pure test authoring on an existing pure function; a couple of hours.

## Risks / dependencies

- None. Independent of all other plans; safe to land first.
