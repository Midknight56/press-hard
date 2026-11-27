# Requirements Document

## Introduction

A clerk who gets a copy back wants to check it against the handover saved in the Library. Today the clerk tears off the saved copy, finds it in the downloads and chooses it on the Check a copy page, next to the received file. This spec lets one button in the Library do the first half. It changes no file in `core/` or `mcp/`.

## Requirements

### Requirement 1: Compare a saved handover with a received copy
**User Story:** As a rental clerk, I want to press one button on a saved record and then choose only the copy I got back, so that I do not hunt for my own file.

#### Acceptance Criteria
1. THE SYSTEM SHALL show a button `Compare with a copy` on every saved record row of the Library, reachable with the keyboard, with an accessible name that holds the visible text and the seal words of that record.
2. WHEN the button is pressed THEN THE SYSTEM SHALL open the Check a copy page with the saved record already loaded as the first copy, labelled `Your saved copy` with its seal words.
3. WHEN the clerk then chooses one received copy file THEN THE SYSTEM SHALL show the same line by line comparison as the two file route: the same verdict texts, the same changed lines, the saved copy first and the received copy second.
4. WHEN the saved record is not in this device any more THEN THE SYSTEM SHALL say so in plain words and SHALL keep the normal two file route.
5. THE SYSTEM SHALL keep the one file, two file and example routes of the Check a copy page as they are.
6. THE SYSTEM SHALL send nothing off the device. The saved record is read from the store of this device and no request is made.
