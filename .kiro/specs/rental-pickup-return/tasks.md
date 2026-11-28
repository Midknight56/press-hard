# Implementation Plan

After each finished task, add one row to `docs/kiro-log.md` on the same day. Leave the Credits cell empty.

- [x] 1. Core: the reserved `pickup-seal` line (`core/tests/rental.test.ts` first, seen failing 2 of 5)
- [x] 2. App: pickup form, start return, sample, copy names, Library button, first screen buttons, landing links
- [x] 3. Check page: pair panel in either order (`app/tests/rental.test.ts`)
- [x] 4. The release operator ran all 178 headless browser tests on 28 November 2026, including linked rentals, offline reload, contrast, layout and older single-record flows.
- [x] 5. Repair: pair panel ink, locked seal line, canonical video link (e2e/rental-readable.spec.ts, core/tests/readme-top.test.ts)
- [x] 6. Compare pickup and return: buttons on the form picker and the saved copies screen open the Check a copy page; a ready example (verify/#rental-example) makes and seals two made-up copies with the real core and checks them (app/tests/compare-pair.test.ts, e2e/compare-pair.spec.ts not run)
