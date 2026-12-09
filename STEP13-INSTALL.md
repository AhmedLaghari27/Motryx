# MOTRYX — Phase 2, Step 13

This patch extends your completed Step 12. It replaces the GO placeholder with a real GPS performance run screen. It does not rebuild Step 12 or add Step 14 history.

## Install yourself

1. Back up or commit your current project first.
2. Extract this ZIP directly into `/Users/macbookair/Desktop/Car-App/motryx`, merging its `src` and `tests` directories and replacing the matching files. Do not replace the whole src directory with Finder.
3. From Terminal, the equivalent command is `unzip -o /path/to/MOTRYX-Step13.zip -d /Users/macbookair/Desktop/Car-App/motryx` (replace the ZIP path).
4. Run `npm run typecheck`, `npm run lint`, and `npm test -- --runInBand`.
5. Launch your development build with `npm start -- --dev-client`, or rebuild your release APK through your usual build flow to put these JavaScript changes into a standalone app. An already-installed release APK does not change when you extract source files.

No packages, native configuration, migrations, or new permissions are required. Only the listed patch files are included. Your project was not modified while this ZIP was prepared.

## Use

GPS Speed → Performance tests → choose a test → confirm closed course → hold to arm → existing countdown → run screen.

The screen shows GPS speed, elapsed seconds, distance, test state and quality. Speed uses your km/h or mph preference; distance uses meters or feet. Stop cancels immediately. Crossing the finish threshold freezes a basic finished summary. Runs are not saved yet; results/history are Step 14.

## Measurement choices

- Uses accepted GPS fixes and their sensor timestamps, independent of OBD. Time and distance update with fixes and do not extrapolate while waiting for GPS.
- Standing runs begin crossing 1 km/h; no rollout subtraction. Braking begins crossing down through its start speed and ends at 1 km/h to avoid false GPS-zero precision. These thresholds affect comparison with other timing tools.
- Rolling runs use the selected speed threshold. Distances use exact 201.168 m / 402.336 m targets.
- Interpolation requires consecutive accepted fixes no more than 1.5 seconds apart and no intervening rejected fixes. Fair accuracy, low/unknown sample rate or gaps flag coarse timing. Display precision is 0.1 seconds, not a guarantee of accuracy.
- Stale/lost GPS, approximate location, revoked access and app interruptions invalidate a run. Delayed sensor timestamps cannot masquerade as fresh arrivals. Leaving the screen ends tracking for its owner and clears the flow.
- Finish detection, cancellation and invalid states are separate. A stopped run is never presented as completed. Extremely sparse crossings that imply a zero-duration result are invalidated.

## Validation

Passed in the isolated staging copy: TypeScript, ESLint, 52 Jest suites / 463 tests. Includes crossing/interpolation, standing/rolling/braking/distance, delayed fixes, coarse quality, automatic completion, Stop, app interruption and UI completion tests.

No physical phone or controlled-course testing was performed. Before release, verify on your phone: countdown to waiting state; Stop; GPS loss; permission removal; background/foreground; finished readouts; metric/imperial; daylight/night; large text and small-screen layouts. Validate timing against a trusted reference only on a legal closed course. GPS estimates are not certified timing equipment.

## Base

Prepared against commit c96b60512dd609abf883f6afb55f85c7dfcec007. STEP13-MANIFEST.json contains original and replacement hashes for every changed file, so later edits can be checked before overwriting.

API references checked: https://docs.expo.dev/versions/v58.0.0/ , https://reactnative.dev/docs/appstate , https://reactnative.dev/docs/usewindowdimensions .
