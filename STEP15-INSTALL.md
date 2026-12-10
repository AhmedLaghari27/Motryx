# MOTRYX — Phase 3, Step 15: Advanced dashboard editor

Requires your installed Steps 13 and 14. Built against your Step 13 and 14 zips on top of the Step 12 code; it is not a complete project or an APK.

## Install

Back up or commit first. Merge into the project root, replacing matching files (do not replace the whole src folder in Finder):

```bash
unzip -o "$HOME/Downloads/MOTRYX-Step15.zip" -d "$HOME/Desktop/Car-App/motryx"
```

Then `npm run typecheck`, `npm run lint`, `npm test -- --runInBand`. Rebuild your APK to get the JavaScript changes; install over the existing app to keep your data.

No new packages, permissions, native configuration or database migrations. Layouts are saved in the existing key-value store under `motryx.dashboards.v1`.

## What it adds

- **Saved layouts** (up to 8): create, duplicate, rename, switch, delete (asks first; the last one cannot be deleted).
- **Pages** (up to 6 per layout): add, rename, reorder, delete (asks first), and switch from chips on the cockpit.
- **Per sensor**: display as Number, Gauge or Bar; Normal or Wide; move earlier/later; move to another page; remove.
- **Gauge ranges**: set the scale of a gauge or bar, typed in the units you see (metric or imperial) and stored in the sensor's own unit. Defaults per sensor; "Use default" resets. The range is only a drawing scale, not a limit or alarm.
- Up to 16 sensors per page. Only the open page is polled, and recording uses the open page.
- Your existing cockpit moves into the first layout ("Main", "Page 1") the first time this version starts, keeping order and widths.
- Live Data's + button adds to the open layout and page, says which, and explains when a page is full.
- Erase all data also removes layouts. Privacy text updated.

## Honest limits

- No drag and drop. Reordering and resizing are buttons (labelled, work with a screen reader). Drag and drop needs on-device testing I could not do, so I did not ship it half-working.
- Resize is Normal or Wide only (no free resizing).
- Gauges and bars draw only live or stale readings; unsupported, unknown, error and waiting states show the empty track and their usual text. A value outside the range shows the true number and "Outside the gauge range".
- Layouts are not shared or synced between phones, and not exported.
- Seen only in automated tests and a build export. Not checked on a phone: gauge look in daylight/night, large text, small screens, landscape, editing on a real device.

## Validation

TypeScript, ESLint, 60 Jest suites / 518 tests, and an Android JS bundle export, all passing on Step 12 + your Steps 13 and 14 + this patch. STEP15-MANIFEST.json holds original and replacement hashes; if you edited one of those files since Step 14, merge it rather than replacing it.
