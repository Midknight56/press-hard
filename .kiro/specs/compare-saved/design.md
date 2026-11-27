# Design Document

## Overview

The app page and the Check a copy page are two pages of one origin and share one IndexedDB store. The Library button goes to `../verify/#saved=<64 hex seal>`. The Check a copy page reads the seal from the address, cleans the address, reads the record with `store.getSealed(seal)`, builds the copy file text of the record with `prepareCopy` (the same text Tear off writes) and takes that text as its first copy. The check and the comparison are the existing ones in `verify/check.ts` and `verify/page.ts`, so the verdicts and the changed lines are the same as the two file route.

## Places that change

- `app/src/screens/library.ts`: new option `onCompare(seal)` and a button `data-control="compare-<first 8 of seal>"`, text `Compare with a copy`, `aria-label` `Compare with a copy, <seal words>`. It sits after `Tear off`.
- `app/src/main.ts`: `onCompare` goes to the verify page with the seal in the address.
- `app/src/verify/page.ts`: two new methods.
  - `useSaved(record)` takes a saved record as the first copy. It shows a block `data-role="saved-copy"` with `Your saved copy` and the seal words, sets the file button to `Choose the received copy` (one file), hides the seal words box (it would check the saved copy) and shows no result until a received file is chosen. With a saved copy, one chosen file is the second copy. More than one file gives `Choose one copy file. Your saved copy is the first.`
  - `showSavedMissing()` shows `This saved copy is not on this device any more. Choose the copy files yourself.` (`data-role="saved-missing"`) and changes nothing else.
- `app/src/verify/main.ts`: reads `#saved=`, opens the store, calls one of the two methods.
- Tests: `app/tests/compare-saved.test.ts` (unit, first) and `e2e/compare-saved.spec.ts` (browser). One step each in `e2e/good-path.spec.ts` and `e2e/bad-path.spec.ts`.
- `app/src/app.css`: a style for the saved copy block, 12 px or more, nothing under 44 px high for controls.

## Not changed

The store, the copy file builder, `core/`, the example route (`#compare`), the one file and two file routes.

## Risk

The Library row gets a fourth or fifth button. The layout test at 360x640 may show a control out of place. If so, fix the style and do not remove a check.
