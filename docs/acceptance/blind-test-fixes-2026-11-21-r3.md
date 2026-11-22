# Press Hard: round 3 checks, 2026-11-21

Only the Press Hard sections of `D:/Projects/kiroween/blind-test/gem1/REPORT.md` and `D:/Projects/kiroween/blind-test/gem3/REPORT.md` apply. Their limits on what their scripts could test are not app faults. Read all four files in `.kiro/steering` first. Kept work in the supplied checkout. Did not deploy or add a Kiro log row.

## Problems and results

States record the result before the app text changed. REPRODUCED rows are fixed below. Repeated descriptions and recommendations in each report refer to the same rows.

Tests below are in `e2e/blind-test-r3.spec.ts` unless marked unit. Every screen claim was checked at 360x640, 390x844 and 1920x1080 in a headless browser with sound muted. Screenshots are normal screen views, not full page pictures.

| Tester | Problem | State | Test name | What I saw and fix | Files |
| --- | --- | --- | --- | --- | --- |
| gem1 | Blue pen blocks landing form rows on phone and desktop | NOT REPRODUCED | landing copy rests with no blue fold over the rows in a normal viewport | The blue drawing is the folded paper edge, not a pen. The landing copy settles with that fold hidden. Scrolled to the names and checked the normal screen view. No app change. | `site/loop.ts`, `site/site.css`, `e2e/blind-test-r3.spec.ts` |
| gem1 | Blue pen blocks names, item, mileage and notes on the sealed copy | NOT REPRODUCED | post-seal copy screen: no pen covers form rows and show carbon copy reveals full copy | The initial view deliberately shows a partial top copy over the carbon copy, with a blue folded edge. This can cross text in that partial view. Show carbon copy already removes the fold and shows the whole record on phone and desktop. There is no pen or inaccessible form row. Kept the working control and app look. | `app/src/screens/copy.ts`, `app/src/form/theme.css`, `e2e/blind-test-r3.spec.ts` |
| gem1 | Long strings are cut off rather than wrapping or scrolling while editing | NOT REPRODUCED | long names scroll to both ends and unicode stays intact | A long name with symbols and emoji stays intact. End scrolls to the end; Home scrolls back to zero. Sealing preserves the whole name; the full carbon copy wraps it without text overflow. Ellipses in an unfocused single line input do not discard its value. No app change. | `app/src/form/index.ts`, `app/src/look.css`, `e2e/blind-test-r3.spec.ts` |
| gem1 | Enter does nothing when only seal words are given | NOT REPRODUCED | words explain the file step before typing and Enter keeps the missing file message | Typing already shows Choose the copy file to check these words. Enter keeps that message. The check needs the actual copy file; words alone cannot supply a record to check. No new Enter action. | `app/src/verify/page.ts`, `e2e/blind-test-r3.spec.ts` |
| gem1 | The words field does not explain the file requirement before typing | REPRODUCED | explains before typing that seal words need a copy file first (unit); words explain the file step before typing and Enter keeps the missing file message | The original hint explained the words but omitted the file step. Added Choose a copy file first before that explanation. Both tests failed on the missing sentence before the fix. | `app/src/verify/page.ts`, `app/tests/blind-test-r3.test.ts`, `e2e/blind-test-r3.spec.ts` |
| gem3 | Check a copy does not name the required file type | REPRODUCED | verify page hint specifies that copy files are .html files (unit); verify page file hint explicitly states .html copy file | The picker already accepted HTML files but the visible hint did not say that. It now starts Choose one copy file (.html) first. Both tests failed on the missing file type before the fix. Kept the earlier one file versus two files guidance. | `app/src/verify/page.ts`, `app/tests/blind-test-r3.test.ts`, `e2e/blind-test-r3.spec.ts` |
| gem3 | Fixed toolbar prevents access to phone signatures | NOT REPRODUCED | each signature and the seal circle can scroll fully above the real toolbar; fill screen: scrolled to the signatures, the stamp bar covers no part of the signature boxes or stamp | Scrolled to each signature separately. Both boxes fit above the actual fixed bar, and nine points in each box reach the box or its ink. Existing bottom space is enough at both phone sizes. No padding change. | `app/src/look.css`, `e2e/blind-test-r3.spec.ts` |
| gem3 | Toolbar covers desktop signatures | NOT REPRODUCED | each signature and the seal circle can scroll fully above the real toolbar; fill screen: scrolled to the signatures, the stamp bar covers no part of the signature boxes or stamp | At 1920x1080 the stamp controls sit beside the paper. Each signature is fully in view and reachable. No app change. | `app/src/look.css`, `e2e/blind-test-r3.spec.ts` |
| gem3 | Stamp circle stays blocked by the toolbar on phone or desktop | NOT REPRODUCED | each signature and the seal circle can scroll fully above the real toolbar | The circle fits above the phone bar after scrolling. At desktop it is visible at the foot of the paper beside the controls. Confirmed document end is reachable. No app change. | `app/src/look.css`, `e2e/blind-test-r3.spec.ts` |
| gem3 | Emoji look different from handwriting within a name | TASTE | long names scroll to both ends and unicode stays intact | Emoji use the system drawing style. Text, accents and emoji survive editing and sealing. Kept the bundled handwriting font and fallback fonts. | `app/src/fonts.css`, `e2e/blind-test-r3.spec.ts` |
| gem1 | Prefer the decorative folded edge docked or faded away | TASTE | post-seal copy screen: no pen covers form rows and show carbon copy reveals full copy | The existing Show carbon copy control reveals the whole copy without motion. Kept the paper fold design. | `app/src/screens/copy.ts`, `app/src/form/theme.css` |

No other Press Hard fault or unclear term was reported. The testers' descriptions of legal usefulness are their interpretations, not a new claim made by this change.

## Kept and extended the unfinished tests

- Kept the original unit test and its expected value.
- Kept all seven original browser cases and their expected values. Extended the copy check to use Show carbon copy on desktop too.
- Added real screen checks for each signature, the seal circle, the landing form and the two hints. These measure the actual fixed bar without changing its position for the measurement.
- Added long input, accent and emoji checks through editing, signing and sealing.
- Added the second missing help text test in both unit and browser tests.
- A new measurement helper initially treated decoration as a click target. That was a test error: the seal circle and landing demo deliberately have `pointer-events: none`. Corrected the helper to accept their containing paper as the pointer target. Kept its screen bounds and toolbar checks, its nine checked points, and the separate hidden fold check. No app change was made for this test error.

## Checks

| Check | Result |
| --- | --- |
| Original unfinished unit test, before app changes | Exit 1. Expected `copy file (.html)` was absent. |
| Original seven unfinished browser cases, before app changes | Six passed. File type hint failed for the same reason. Exit 1. |
| Both help text unit tests, before app changes | Both failed for the missing words. Exit 1. |
| Extended browser checks, before app changes | Both help text checks failed. Long input and the original overlap checks passed. The first version of the new helper also failed on noninteractive decoration, as explained above. |
| Focused checks after the help text fix | Two unit tests and 17 browser tests passed. Both commands exited 0. |
| First full `npm run verify:e2e` | Exit 1. Earlier round 2 test required `one copy file`; 455 other app tests passed. Corrected the app text to keep `one`. No earlier test changed. |
| Final `npm run verify:e2e` | Exit 0. Type checks, lint and build passed. Core: 272 tests. MCP: 31 tests. App: 456 tests. Browser: 105 tests, including all 20 round 3 cases. No earlier test was weakened, skipped or deleted. |

The final full check passed the original full path: pick, fill, add a photo, sign twice, hold the stamp, tear off, open the file, check the seal, change a line and see the broken seal. It includes prior layout, text size, spacing, contrast, reduced motion, print, offline and error path tests.

The console includes Node's `NO_COLOR` and `FORCE_COLOR` warning. PowerShell prints a `NativeCommandError` wrapper for that stderr line. The command still exited 0; it was not an app console error or a failed check.

## Saved evidence

Full command output: [verify.log](blind-test-r3-evidence/verify.log).

Each screen size has five saved normal screen pictures: `giver`, `receiver`, `circle`, `landing-rows` and `check-hints`. All 15 files are in [blind-test-r3-evidence](blind-test-r3-evidence/).

| Size | Signature | Stamp circle | Landing rows | Fixed help text |
| --- | --- | --- | --- | --- |
| 360x640 | [Receiver](blind-test-r3-evidence/360x640-receiver.png) | [Circle](blind-test-r3-evidence/360x640-circle.png) | [Rows](blind-test-r3-evidence/360x640-landing-rows.png) | [Hints](blind-test-r3-evidence/360x640-check-hints.png) |
| 390x844 | [Receiver](blind-test-r3-evidence/390x844-receiver.png) | [Circle](blind-test-r3-evidence/390x844-circle.png) | [Rows](blind-test-r3-evidence/390x844-landing-rows.png) | [Hints](blind-test-r3-evidence/390x844-check-hints.png) |
| 1920x1080 | [Receiver](blind-test-r3-evidence/1920x1080-receiver.png) | [Circle](blind-test-r3-evidence/1920x1080-circle.png) | [Rows](blind-test-r3-evidence/1920x1080-landing-rows.png) | [Hints](blind-test-r3-evidence/1920x1080-check-hints.png) |

The preview server stopped at the end of the test command. No package was added. No browser window opened. Changed text files and the saved log use UTF-8 without a byte order mark and LF line endings.
