---
name: check-form-guides
description: Check the form list and privacy count in the current Press Hard files or a saved version. Report each mismatch with its file and line.
---

# Check the form guides

The forms people can pick are the templates registered in `app/src/templates/index.ts`. Two guides list them in their "Pick a form" step: `README.md` and `.kiro/steering/product.md`. The privacy text in `app/src/privacy.ts` says how many forms there are. The tool compares them and changes nothing.

## How to run it

1. Call `check_form_guides` once per version the person asks for. Pass `{"revision": "<git commit>"}` for a saved version.
2. When the person gives no version, call it with `{}`. It then reads the current working files, including edits that are not saved in git.

## What to report

- The form count from the result.
- Each finding with its file, line, expected and actual, copied from the tool result.
- If the status is `unreadable`, name the `source` and give the tool's `reason`. Do not call that a match, and do not say the guides are fine.
- If the status is `match`, say the form list and the privacy count match the registered forms.

Never say a guide matches from memory. If the tool fails, quote its error text and stop.
