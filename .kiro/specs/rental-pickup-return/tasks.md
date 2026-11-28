# Implementation Plan

After each finished task, add one row to `docs/kiro-log.md` on the same day. Leave the Credits cell empty.

- [x] 1. Core: the reserved `pickup-seal` line (`core/tests/rental.test.ts` first, seen failing 2 of 5)
- [x] 2. App: pickup form, start return, sample, copy names, Library button, first screen buttons, landing links
- [x] 3. Check page: pair panel in either order (`app/tests/rental.test.ts`)
- [x] 4. The release operator ran all 178 headless browser tests on 28 November 2026, including linked rentals, offline reload, contrast, layout and older single-record flows.
- [x] 5. Repair: pair panel ink, locked seal line, canonical video link (e2e/rental-readable.spec.ts, core/tests/readme-top.test.ts)
- [x] 6. Compare pickup and return: buttons on the form picker and the saved copies screen open the Check a copy page; a ready example (verify/#rental-example) makes and seals two made-up copies with the real core and checks them (app/tests/compare-pair.test.ts, e2e/compare-pair.spec.ts not run)
- [x] 7. Plain words: a linked return shows the pickup's four seal words and its date (a new locked, signed text line `pickup-date` holds the pickup's sealed-at text; older returns have none and show no date). Dates read `27 November 2026, 09:00 UTC` from the signed text, with no time zone shift. The full seal stays in the record, the file and the check. The damage notes line is a text area that grows to its text (`core/tests/dates.test.ts`, `app/tests/pickup-words.test.ts`; browser tests not run)
