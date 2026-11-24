# Improvements of 24 Nov 2026

## Item 1. Both ways to try, on the first screen

Done.

What changed:
- `site/index.html`: a new row above the loop holds "Try it prefilled: rental return" (`open-prefilled`, same target `app/#prefilled`, moved up from the bottom row) and the new "Compare two copies" (`open-compare`, link `verify/#compare`). "Open the app" stays in the bottom row.
- `site/site.css`: the new row is a column with 12 px between the two actions.
- `app/vite.config.ts`: the build copies `mcp/demo/rental-return-good.html` and `rental-return-changed.html` into `dist/examples/` with `copyFileSync`, so the bytes are the same. `app/scripts/precache.ts` lists `examples/` files, so the service worker keeps them for offline use.
- `app/src/verify/page.ts`: new `loadExample`. It runs the same check code as a chosen file, leaves the file picker empty, and shows the label "Example: two copies of one rental return". A file the visitor chooses removes the label. The page words are unchanged: "First copy: Seal matches", "Second copy: Changed after sealing".
- `app/src/verify/main.ts`: on `#compare` it reads the two example files from the site and loads them as examples. The address is cleaned afterwards.
- `app/src/app.css`: style of the label.

Tests:
- `e2e/improvements-2026-11-24.spec.ts`, 7 tests: both actions inside the first view at 360x640, 390x844 and 1280x720 (above the loop, 12 px apart, 44 px high, 16 px edges); compare page with no visitor file, both results, only the Mileage line marked with 48210.5 and 12.5; own file replaces the example; the served example bytes equal the bytes in `mcp/demo`; reverse order of two chosen files; offline after the first load, one tap on each action (the prefilled form has the stamp enabled, `aria-disabled="false"`, as in the existing prefilled flow).
- `app/tests/improvements-2026-11-24.test.ts`: the example files in the offline list, the order of the landing page controls, the example label and results.

Failed first: yes. Before the code, 6 of the 7 browser tests of this item failed (the three size tests, compare page, served bytes, offline) and the unit file failed to load. The reverse order test passed at once, because the check page already did this when two files are chosen; it stays as a guard.

## Item 2. The handoff after Tear off

Done.

What changed:
- `app/src/tear-status.ts` (new): the lines for each result and `runTearOff`, which writes them and offers "Try again" after a cancelled share.
- `app/src/screens/copy.ts`: the status (`data-role="tear-status"`, `role="status"`, `aria-live="polite"`) now sits in the bar with the "Tear off the copy" button and is returned as `status`. On a phone it lies on the bar just above the buttons. From 900 px it is the next item after the buttons.
- `app/src/main.ts`: Tear off uses `runTearOff`. A blocked browser store is read from `store.persistent`. In the Library the result now sits in the row of the record, beside its Tear off button.
- `app/src/look.css`: style of the status and of "Try again" (44 px high, 16 px text, paper colour on the dark bar).
- Texts: download "Saved as <file name>. Give this file to the other person."; share "Shared through the share menu."; cancel "Share cancelled." and the control "Try again" (`data-control="tear-off-retry"`); blocked storage adds "Keep this file. It is not kept on this phone."
- A second try builds the same copy file from the same record. Tear off never saves to the Library, so no second entry appears.

Tests:
- Unit, 8 tests in `app/tests/improvements-2026-11-24.test.ts`: lines per result, no dash between words, `runTearOff` with retry, the failed attempt text, identical bytes of two tries.
- Browser, 4 tests in `e2e/improvements-2026-11-24.spec.ts` at 390x844: download, share, cancel then retry (same bytes, one Library entry), blocked storage. Each needs the polite status in view, next to the "Tear off" button.

Failed first: yes. Unit file failed to load (no `tear-status` module). The 4 browser tests failed on the old build ("Copy saved to your downloads." or no `aria-live`).

## Item 4. Show the damage in the prefilled rental return

Done.

What changed:
- `app/scripts/draw-sample-photos.ts` (new): draws the two pictures on a canvas in a headless Chromium page and writes them, with real width, height and digest, between the markers in `app/src/templates/sample.ts`. The digest is the SHA-256 of the JPEG bytes, from `sha256Hex` in core, as `photoFromResult` does. Run: `node app/scripts/draw-sample-photos.ts` (after `npm run build --workspace core`).
- `app/src/templates/sample.ts`: the two 32 by 24 patterns are replaced by two 480 by 360 pictures (front: side view of a small cargo trailer, 14919 bytes; back: close up of a scratch on its left panel, 17261 bytes). The comment above them is updated. Nothing else in the record changed.
- The demo copies in `mcp/demo/` and every copy of them are untouched. `mcp/scripts/make-demo-copies.ts` builds from `core/tests/fixtures/rental-return.json`, not from `sampleRecord`, so it needed no copy of the old photos and was not edited.

What Kiro saw (one screenshot, fill screen at 390x844): the left photo is a blue trailer seen from the side with one wheel, a drawbar and a yellow mark on its left panel. The right photo is a blue panel close up with rivets and a long light scratch with a rust spot. They are drawings, not photographs. On the fill screen each is about 100 px wide.

Tests:
- `app/tests/improvements-2026-11-24-b.test.ts`: both photos at least 320 px wide, at most 40 KB, digest equals the SHA-256 of the bytes, width and height equal the JPEG header, digests differ from the two old ones, the fields point at the new digests, the record still seals, the good demo copy equals the copy built from the fixture, and the script does not mention the sample.
- `e2e/improvements-2026-11-24-b.spec.ts` at 390x844: "Try it prefilled", seal, the copy shows its photos at 120 px wide or more (natural width at least 320).

Failed first: yes. Unit: 5 of 6 failed on the old code (the demo copy test passed at once, as it should: the script never used the sample). Browser: failed on the old build. A first version of the browser test counted exactly 2 pictures on the copy screen, but the copy screen holds 4 (more than one sheet). I changed the test to check every visible picture and at least 2 of them. This was a mistake in my test, not a weakened check.

## Item 6. Find a saved return by item or person in Library

Done.

What changed:
- `app/src/store.ts`: list entries now carry `item` (first text field), `giver` and `receiver`, read from the stored sealed record each time the list is read. Nothing new is written, so records saved before this change are found too. New `entryMatches(entry, query)`: case does not matter, empty text matches all. Record format and seal are not touched.
- `app/src/screens/library.ts`: each sealed row also shows "Item: ..." and "Given by ..., received by ...". A search box above the list, label "Find by item or name" (`data-control="library-search"`, type search), filters rows as the person types. With no match the line "No record matches" shows (`data-role="no-match"`). The box is hidden while no record is saved. Unfinished drafts always show.
- `app/src/app.css`: the box is 44 px high, full width inside the screen edges.

Tests:
- `app/tests/improvements-2026-11-24-b.test.ts`: two sealed rental returns of the same day, one put into IndexedDB the old way (record only), found by item and by name, case ignored; screen tests for the rows, the label above the list, filtering, and the no match line.
- `e2e/improvements-2026-11-24-b.spec.ts` at 390x844: seals two records, rows show item and names, the box is 44 px high and 16 px from the edge, typing a name leaves one row, a no match text shows "No record matches".

Failed first: yes. Unit 7 of 10 failed (3 passed: demo copy guard and two photo checks that needed no code). Browser: the Library test failed on the missing names; the photo test also failed.

## Old tests changed in this run

- `app/tests/store.test.ts`, one test: `listSealed` compared entries with `toEqual` on three keys. The entries now have three more keys (`item`, `giver`, `receiver`), so the expected objects got them. The check stays as strong.

No layout, words, a11y, offline or print test was changed.
## Existing test changed

- `e2e/good-path.spec.ts`, line 72: it expected the old text "Copy saved to your downloads." Now it expects "Saved as <the downloaded file name>. Give this file to the other person." This is the text that item 2 replaces. The check stays as strong: it still reads the status and now also checks the file name.

No layout, words, a11y, offline or print test was changed.

## Final runs

- `npm run verify`: exit 0 on the second run (525 app tests, with the core and mcp tests). The first run stopped on one mcp test, `form-guide.test.ts` "gives each saved version its own result", a 30 second timeout in a git based test that this work does not touch. The second run passed it. The cause was not found.
- `npx playwright test` from the root: 166 passed, 0 failed (headless, 32 GB free before the run).

Not checked: a real phone, a screen reader. The photos were looked at once on the fill screen only. Not deployed, nothing committed.