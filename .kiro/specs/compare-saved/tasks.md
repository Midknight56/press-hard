# Implementation Plan

After each finished task, add one row to `docs/kiro-log.md` on the same day. Leave the Credits cell empty. The owner fills it.

This spec edits files in `app/`, `e2e/`, `docs/kiro-log.md` and this folder only. It edits nothing in `core/` or `mcp/`.

Write every file as UTF-8 with no byte order mark and with LF line endings. On Windows, do not write files with PowerShell `Set-Content` or `Out-File`.

- [x] 1. Compare a saved record with a received copy
  - Write `app/tests/compare-saved.test.ts` and `e2e/compare-saved.spec.ts` first (the unit test of how the page takes a saved record, the browser path with a changed and an unchanged received copy, and the deleted record). Run them and see them fail for the right reason.
  - Add `useSaved` and `showSavedMissing` to `app/src/verify/page.ts`, read `#saved=` in `app/src/verify/main.ts`, add the button to `app/src/screens/library.ts` and `app/src/main.ts`, add the style.
  - Add one step to `e2e/good-path.spec.ts` and one to `e2e/bad-path.spec.ts`.
  - Verify: `npm run verify:e2e` exits 0.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_
