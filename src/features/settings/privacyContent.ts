export type PrivacyItem = { title: string; body: string };

/** Plain statements about what the app does today. Update this whenever that changes. */
export const PRIVACY_ITEMS: readonly PrivacyItem[] = [
  {
    title: 'Your data stays on this phone',
    body: 'Motryx has no account and no server. Vehicles, settings and recorded sessions are stored only on this device, and Motryx does not send them anywhere.',
  },
  {
    title: 'Bluetooth',
    body: 'Used only to find and talk to your OBD-II adapter. On Android 11 and older the system also asks for Location, because it requires it to scan for Bluetooth devices. Motryx does not use your position for this.',
  },
  {
    title: 'Location',
    body: 'Used only on the GPS Speed screen, and only while it is open. Motryx never tracks you in the background, and your location is not saved or sent anywhere.',
  },
  {
    title: 'What a recording holds',
    body: 'The sensor values you choose on your Cockpit, with times. Recordings contain no location. They are never recorded unless you tap Record.',
  },
  {
    title: 'Fault codes',
    body: 'Codes are read from your car and shown on screen. They are not saved by Motryx, and are never cleared unless you confirm it.',
  },
  {
    title: 'Deleting your data',
    body: 'In Settings you can delete all recorded sessions, or erase everything Motryx keeps. Uninstalling the app also removes it.',
  },
];
