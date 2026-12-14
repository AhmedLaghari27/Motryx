export type PrivacyItem = { title: string; body: string };

/** Plain statements about what the app does today. Update this whenever that changes. */
export const PRIVACY_ITEMS: readonly PrivacyItem[] = [
  {
    title: 'Your data stays on this phone',
    body: 'Motryx has no account and no server. Vehicles, settings, cockpit layouts, recorded sessions, fault code history, maintenance records and performance runs are stored on this device. Database backups are disabled. Reports and run summaries are shared only when you choose Share and select a destination.',
  },
  {
    title: 'Bluetooth',
    body: 'Used only to find and talk to your OBD-II adapter. On Android 11 and older the system also asks for Location, because it requires it to scan for Bluetooth devices. Motryx does not use your position for this.',
  },
  {
    title: 'Location',
    body: 'Used by GPS Speed, Drive when GPS speed is selected, and performance tests while open. Motryx never tracks you in the background. Performance history saves time, distance, vehicle, date and GPS quality, but not coordinates or route traces.',
  },
  {
    title: 'What a recording holds',
    body: 'The sensor values you choose on your Cockpit, with times. Recordings contain no location. They are never recorded unless you tap Record.',
  },
  {
    title: 'Cockpit layouts',
    body: 'Your saved layouts, pages, gauge styles and ranges are stored on this phone only. They hold sensor names and display choices, no readings.',
  },
  {
    title: 'Maintenance records',
    body: 'Only what you type: the work, date, odometer, notes and reminders. Motryx never reads the odometer from the car. Records stay on this phone and are deleted with the vehicle.',
  },
  {
    title: 'Sharing a report',
    body: 'Sharing a report or CSV hands the text to the app you choose. Motryx itself uploads nothing, and what happens next depends on that app.',
  },
  {
    title: 'Performance history',
    body: 'Arming a test saves a local checkpoint. Completed, cancelled and invalid runs remain in history, including interruptions. You can delete individual runs in Run history.',
  },
  {
    title: 'Fault codes',
    body: 'Codes are read from your car and shown on screen, and never cleared unless you confirm it. Each reading is also kept on this phone, with its date and the vehicle, so Vehicle health can show which codes come back. Nothing is uploaded. You can turn this off in Settings or delete a vehicle\'s history in Vehicle health.',
  },
  {
    title: 'Deleting your data',
    body: 'In Settings you can delete all recorded sessions, or erase everything Motryx keeps. Uninstalling the app also removes it.',
  },
];
