# MOTRYX — Phase 2, Step 14: Run results and history

Requires your installed Step 13. This patch was built against the current project including its uncommitted Step 13 files. It is not a complete project or an APK. No changes were applied to the original project.

## Extract yourself

Back up or commit your project first. Merge the ZIP into the project root, replacing matching files. Do not replace the entire src folder in Finder.

If downloaded to Downloads:

```bash
unzip -o "$HOME/Downloads/MOTRYX-Step14.zip" -d "$HOME/Desktop/Car-App/motryx"
```

Then run `npm run typecheck`, `npm run lint` and `npm test -- --runInBand`. Restart the development server, or rebuild your release APK through your normal build flow. Extracting source files does not update an already installed standalone APK. Install the update over the existing app to preserve local history; do not uninstall it.

No new dependencies, permissions or native configuration changes are required. Database migration 3 runs automatically and adds performance_runs without modifying existing records. Do not downgrade to an earlier app after migration without a compatible database backup: earlier builds refuse newer schema versions.

## Included

- Automatic local saving when an armed test completes, is cancelled, or becomes invalid.
- Result details: vehicle captured when arming, date, elapsed time/distance, status/reason, accepted/rejected samples, lowest reported sample rate, worst reported accuracy, interpolation and app/method version.
- Local checkpoint when arming; an app killed after that checkpoint is saved leaves an invalid interrupted run rather than a false completion. No route coordinates are stored.
- Results shown immediately after the run. History is available from GPS Speed → Run history, outside the location permission prompt, and from Performance tests.
- History filters for current vehicle and test, virtualized list, individual details and confirmed deletion.
- Personal bests for the same known vehicle, test and timing method, only on completed non-coarse runs with zero rejects, known accuracy at most 5 m and rate at least 2 Hz. Unknown vehicles and flagged/invalid/cancelled runs do not qualify. Tied times can share a best.
- Select two runs to compare time and GPS quality. A time delta is shown only when runs qualify as comparable. Weather, slope and surface are unmeasured and explicitly noted.
- Share summary opens the phone's share sheet only after a tap. Sharing is text, not a CSV/PDF file. No automatic upload.
- Save/load errors are visible with retry; unsaved records remain in memory until retried. They cannot survive process termination if the database write failed.
- Erase all Motryx data also clears performance history. Privacy text updated.

Timing calculations and thresholds remain those of Step 13 (phone GPS, 1 km/h standing/braking threshold, no rollout, 0.1 s display). A GPS estimate is not certified timing. Invalid/cancelled partial measurements are labelled partial and never shown as a completed result.

## Validation

Passed in the isolated staging copy:
- TypeScript and ESLint.
- 57 Jest suites / 487 tests.
- New tests cover upgrades from schema versions 1 and 2, persistence/reload, checkpoint replacement, corrupt data, retry after failed writes, deletion ordering, recorder metadata, personal-best eligibility, filters, comparison, explicit sharing, delete confirmation, invalid partial results, and empty/error states.

The ZIP was checked for integrity and each replacement file checked against its manifest hash. Original project files were verified unchanged.

Physical device checks still needed: complete/cancel/interrupt a legal closed-course run, restart and reopen history, revoke location and browse saved history, select a vehicle and compare runs, verify the native share sheet, delete a run, and check small-screen/large-text/daylight layouts. No physical-device or APK build verification was performed for this ZIP.

STEP14-MANIFEST.json records original and replacement hashes. If you edited one of those files since requesting this patch, merge that file rather than blindly replacing it.
