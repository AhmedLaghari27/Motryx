# Drive verification on a phone and car

Use a real adapter and the release app. Set up while parked. Have a passenger handle the phone and record observations while the car moves.

- [ ] Before connecting, check that both dials are empty, show their units and explain the waiting state. Tap Settings → Vehicle tools and verify Diagnostics, GPS Speed, Performance tests and Vehicle health open.
- [ ] Connect the adapter. Compare RPM and OBD speed with the dashboard at idle and during gentle acceleration. Check for a smooth first sweep and steady needles without jumps. Use Android frame timing on a mid-range phone to check the 60 fps target.
- [ ] Select GPS explicitly. Check the source label, deny location once and verify no OBD value appears in its place. Grant access and wait for a fix. Switch between metric and imperial.
- [ ] In bright daylight and under glare, compare Night and Daylight. Check the tick labels, digits, source, age and state. Repeat with large text, TalkBack and reduced motion. Check Glance mode and confirm motion is disabled when requested.
- [ ] Rotate both ways. Verify stacked dials in portrait, side-by-side dials in landscape, accessible controls and no clipped text. Check that the scale and selected source survive rotation.
- [ ] Set a short screen timeout. Leave Drive visible past the timeout, then leave Drive and check that normal sleep returns. Confirm Drive polling and GPS stop on blur and backgrounding.
- [ ] Have the passenger disconnect Bluetooth while moving. Verify stale needles freeze and dim, the age increases, the connection badge updates and missing readings stay empty. Reconnect and confirm only fresh readings resume motion.
