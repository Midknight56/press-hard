# Requirements Document

## Introduction

A rental has two dated events: the pickup and the return. Each is its own record, signed by both people and sealed. The return holds the seal of the pickup in a line that its own seal covers. A judge or clerk can take a rental through both events and ask which damage was already there at pickup.

## Requirements

### Requirement 1: Two separate records
1. THE SYSTEM SHALL offer a Rental pickup form (item, condition, mileage, fuel, damage notes, photos, two signatures) as its own record, sealed like any form.
2. WHEN a pickup is sealed, from the copy screen or from the Library, THE SYSTEM SHALL offer Start the return. The return SHALL be a new record with its own date, condition, photos and signatures. Old signatures and photos SHALL NOT be carried.
3. THE SYSTEM SHALL write each event as its own copy file, named `pickup-<words>.html` and `return-<words>.html`. Each file SHALL check on its own. Old copies keep `copy-<words>.html`.

### Requirement 2: The link is sealed
1. A return SHALL hold the pickup seal in the text line `pickup-seal` of format 1. The seal of the return covers it.
2. `validateRecord` SHALL refuse a `pickup-seal` line that is not a text line, not 64 lower case hex characters, equal to the record's own seal, or on a form other than `rental-return`.
3. A record without that line SHALL stay valid. No existing seal changes.

### Requirement 3: Check the pair
1. WHEN two copy files are chosen, in either order, THE SYSTEM SHALL read them as one rental pair when one is a pickup and the other a return, and show Pickup and Return with their seal dates, integrity, notes and photos side by side.
2. THE SYSTEM SHALL say Matched pair only when both copies match their seals, the return refers to that pickup seal, the item is the same and the return is not sealed before the pickup. Otherwise it SHALL say Not a matched pair and give each reason.
3. THE SYSTEM SHALL say that a seal does not show who signed.
4. Old single copies and pairs of old copies SHALL behave as before.

### Requirement 4: Reachable
1. The landing page SHALL link to the rental sample (`app/#rental`) and to an empty pickup (`app/#pickup`). The first screen SHALL hold both as buttons.
2. The sample SHALL prefill a pickup with one scratch on a cargo trailer and a return with a new dent, with different pictures of the same trailer, and name its sample signatures.
3. All of it SHALL work offline after the first load, with keyboard and at 360 px.

### Requirement 5: Readable on screen (repair)
1. On the Check a copy page, THE SYSTEM SHALL draw the pair panel and the lists of changed parts with ink on their paper, at 4.5:1 or more, for the status, the reasons, the dates, the integrity lines, the notes, the changed label, the damage answer and the photo captions, at 360 px and at desktop width, with a light or dark system setting. At 360 px the two sides stack and the page does not scroll sideways.
2. On a rental return, THE SYSTEM SHALL draw the locked pickup-seal line with its label in its own row and the full seal below it in a plain monospace font, wrapped, at every width, without cutting or changing the seal.
3. The README and submission/devpost.md SHALL carry the video link of docs/demo-video.txt, the one canonical file for it. The link is https://youtu.be/dm2sAGhCRmQ until a replacement upload is checked.
