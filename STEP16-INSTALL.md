# MOTRYX - Phase 3, Step 16: Vehicle health and reports

Requires Step 15 (dashboard editor) installed. Not a complete project and not an APK.

## Install

Commit or back up first. Merge into the project root (do not replace the whole src folder in Finder):

```bash
unzip -o "$HOME/Downloads/MOTRYX-Step16.zip" -d "$HOME/Desktop/Car-App/motryx"
rm -f STEP16-INSTALL.md STEP16-MANIFEST.json
npm run typecheck && npm run lint && npm test -- --runInBand
```

No new packages, permissions or native changes. It adds database migration 4 (three new tables); it runs by itself the first time the app starts and does not touch existing data. Install the new APK over the old app to keep your data.

## What it adds

- **Vehicle health** screen per vehicle (Garage > Health): a plain summary of fault codes, maintenance and sensor trends, with the caveats beside them.
- **Fault code history.** Each successful read of codes in Diagnostics is now saved on the phone (date, vehicle, codes, and which lists the car answered). Diagnostics tells you whether the reading was saved. A code is called "recurring" only when seen on two or more separate days, and "not listed in the latest reading" only when a list that held it actually answered. New Settings > Fault code history switch (on by default) turns saving off; saved history can be deleted per vehicle.
- **Maintenance records** you type yourself: type of work, date, odometer (km or mi), notes, and an optional next-due date and/or distance. Shown as Overdue / Coming up from your own dates and the last odometer you entered. Motryx does not read the odometer and sends no notifications.
- **Sensor trends** from recorded sessions: per-session average for each sensor, drawn as a simple chart with the numbers listed. Sessions with fewer than 20 samples are left out. Nothing is compared until there are 4 sessions; the newest is only called higher or lower when it is further from the earlier average than twice the usual spread between sessions. It never says a value is good or bad.
- **Share.** Report as text, and fault codes, maintenance and per-session sensor averages as CSV, through the phone's share sheet. Text typed by you is protected against spreadsheet formula injection.
- Simulator data is hidden everywhere unless "Include simulator data" is switched on.
- Deleting a vehicle also deletes its code history and maintenance records (recorded sessions are kept, as before). Erase all data removes everything new. Privacy text updated.

## Honest limits

- No PDF export (text and CSV only).
- Summaries describe what was saved. They are not diagnoses and do not predict failures. Codes read before this version were not saved, so history starts with your first reading after installing.
- Trends use whole-session averages, which include warm-up and idling. Different trips are not strictly comparable.
- No push notifications or calendar reminders for maintenance.
- Checked only by automated tests and a bundle build. Not checked on a phone: the chart look, long lists, large text, or sharing to real apps.

## Validation

TypeScript, ESLint, 64 Jest suites / 597 tests and an Android JS bundle export all pass on Step 15 plus this patch. Four test files that changed are included (diagnosticsScreen, preferences, runRepository, vehicleRepository: schema version is now 4). If your own copy of those files differs, merge by hand. STEP16-MANIFEST.json has hashes of originals.
