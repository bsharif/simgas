# Repo hygiene: stop committing tsbuildinfo, remove stray binaries

## Objective

Remove machine-generated and unreferenced binary files from version control and prevent
their return, cutting diff noise and clone bloat.

## Rationale

- **`tsconfig.server.tsbuildinfo` is tracked.** Root cause: unlike `tsconfig.app.json` and
  `tsconfig.node.json` (which set `tsBuildInfoFile` into `node_modules/.tmp/`),
  `tsconfig.server.json` has no `tsBuildInfoFile` override, so `tsc -b` writes its
  incremental-build state to the repo root; `.gitignore` has no `*.tsbuildinfo` entry, so
  it got committed. It churns on every build — noisy diffs and pointless merge conflicts.
- **`Syringe labelling.pdf` (~2.7 MB) sits in the repo root**, referenced nowhere in source
  or docs (grep-confirmed). Unreferenced binary weight in every clone forever. (The
  syringe-label *data* used by the UI lives in code — `ui/components/RightPanel/` — not in
  this PDF.)
- `docs/QRH_complete_June_2023.pdf` **is** referenced material (QRH integration) — keep it,
  but note its size in the decision below.

## Proposed solution

- Add `"tsBuildInfoFile": "./node_modules/.tmp/tsconfig.server.tsbuildinfo"` to
  `tsconfig.server.json`; add `*.tsbuildinfo` to `.gitignore`;
  `git rm --cached tsconfig.server.tsbuildinfo`.
- Delete `Syringe labelling.pdf` from the repo (it remains in history; a history rewrite is
  not worth the disruption for 2.7 MB — note this in the PR). If it turns out to be wanted
  reference material, move it to `docs/` and reference it from a doc instead — confirm with
  the repo owner before deleting, since its provenance is unclear.
- Decide and document a convention for future reference PDFs (keep small ones in `docs/`,
  link out for large ones) in `CONTRIBUTING.md`.

## Implementation steps

1. `tsconfig.server.json`: add the `tsBuildInfoFile` override; run `npm run build` and
   confirm no root-level `.tsbuildinfo` reappears.
2. `.gitignore`: add `*.tsbuildinfo`; `git rm --cached tsconfig.server.tsbuildinfo`.
3. Confirm `Syringe labelling.pdf` is unreferenced (`grep -ri "syringe" --include="*.ts*"
   --include="*.md"` outside the PDF) and remove it (owner confirmation first).
4. Add the reference-material convention line to `CONTRIBUTING.md`.
5. Full build + test to confirm nothing depended on the removed files.

## Affected files/components

- `tsconfig.server.json`, `.gitignore`
- `tsconfig.server.tsbuildinfo` (untracked), `Syringe labelling.pdf` (removed)
- `CONTRIBUTING.md`

## Acceptance criteria

- `git status` stays clean after `npm run build` (no tsbuildinfo churn).
- No unreferenced binaries in the repo root.
- CI green after removal.

## Complexity estimate

**S** — config + file removal; an hour.

## Risks / dependencies

- The PDF deletion needs owner sign-off (provenance unknown); everything else is
  mechanical and safe.
