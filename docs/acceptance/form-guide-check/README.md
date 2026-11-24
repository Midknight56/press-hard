# form-guide-check power

## What it checks

The forms people can pick are the templates registered in `app/src/templates/index.ts`. The power compares them with three places:

- the "Pick a form" step in `README.md`
- the "Pick a form" step in `.kiro/steering/product.md`
- the sentence "one of the five forms" in `app/src/privacy.ts`

It reports each registered form missing from a guide, each listed name that is not a registered form, and a wrong count. Each finding has a file, a line, what was expected and what was found.

It reads the current working files, or one saved git version when you give a commit. It reads only history already on disk. It uses no network and changes no file.

## Install

1. `npm run build --workspace mcp`
2. Set `PRESS_HARD_REPO` to the repository folder.
3. `kiro-cli powers install ./power/form-guide-check`

## Prompt for the proof run

> Check the form list at c31dbf5 and c5daa57. For each version, give the form count and the file and line of every mismatch.

## Proof run

Run on 24 Nov 2026 with Kiro CLI 3.5.0, from a new empty folder, with `PRESS_HARD_REPO` set to this repository:

1. `kiro-cli powers install ./power/form-guide-check` printed `Installed power "form-guide-check"` ([install.txt](install.txt)).
2. One `kiro-cli chat --v3 --no-interactive --trust-workspace --trust-tools="kiro_powers,@formguide"` run with the prompt above exited 0 ([session-output.txt](session-output.txt)).
3. `kiro-cli powers uninstall form-guide-check` printed `Uninstalled power "form-guide-check"`.

The log shows the tool of the installed power called twice, once for each version, and both calls end with `[tool] status: Completed`:

```
[tool] @form-guide-check/formguide/check_form_guides
[tool] @form-guide-check/formguide/check_form_guides
```

| Version | Forms | Result |
|---|---|---|
| c31dbf5 | 5 | mismatch: `.kiro/steering/product.md` line 13 leaves out Tool loan |
| c5daa57 | 5 | match: both guides and the privacy count list all five |

At c31dbf5 the app already offered Tool loan, but the Kiro guide did not list it yet. The later guide fixed that. The `HTTP 429` lines in the log are the service asking the client to wait and try again; the run went on and finished.
