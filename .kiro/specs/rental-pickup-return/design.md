# Design

- `core/src/rental.ts`: constants and `pickupReferenceProblems`, called by `validateRecord`; `pickupReference(record)`. No change to canonical text, seal or copy file. The reference is an ordinary text field, so the seal covers it and the copy file shows it.
- `app/src/rental.ts`: `startReturn`, `linkedReturnTemplate` (pickup seal line locked), `copyKind`, `analysePair`. Time order uses `Date.parse` here, because core reads no clock.
- `app/src/templates/rental-pickup.ts`, `rental-sample.ts`: the form, and the sample. The sample reuses the two trailer pictures of `sample.ts` and draws labels and the new dent on them in the browser canvas, so no second set of pictures is stored.
- `app/src/verify/pair-view.ts` and `page.ts`: the pair panel. Roles come from the records, not from file order.
- `app/src/main.ts`: `#rental`, `#pickup`, Start the return, Tear off pickup and return (reads the pickup from the store of this device).
- Limits: the pair check does not know who signed. A return can only be compared with a pickup file the person has.