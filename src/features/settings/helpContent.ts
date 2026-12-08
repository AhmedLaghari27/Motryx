export type HelpTopic = { id: string; title: string; steps: string[] };

/** Troubleshooting for the first connection. Wording matches what the Adapter screen can show. */
export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: 'choose',
    title: 'Which adapter works',
    steps: [
      'Motryx supports Bluetooth LE (BLE) ELM327 adapters on Android and iPhone. Look for “BLE” or “Bluetooth 4.0” on the box.',
      'On Android it also supports classic Bluetooth ELM327 adapters, the common cheap ones often named “OBDII”. If your phone asks for a PIN such as 1234 or 0000 when you pair it, it is a classic adapter.',
      'iPhones cannot use classic Bluetooth adapters. Wi-Fi adapters are not supported yet.',
    ],
  },
  {
    id: 'first',
    title: 'Connecting for the first time',
    steps: [
      'Plug the adapter into the OBD-II port, usually under the dashboard on the driver’s side.',
      'Turn the ignition on. Starting the engine is best.',
      'BLE adapter: in Motryx, tap the connection badge, then Scan for adapters. Do not pair it in your phone’s Bluetooth settings.',
      'Classic adapter (Android): pair it first in your phone’s Bluetooth settings with PIN 1234 or 0000. Then open the Adapter screen in Motryx and press Connect under Paired Bluetooth adapters.',
      'The first connection to a car can take up to 20 seconds.',
    ],
  },
  {
    id: 'not-listed',
    title: 'Adapter not in the list',
    steps: [
      'A classic adapter does not appear in the scan. It appears under Paired Bluetooth adapters once it is paired in your phone’s settings.',
      'Check that Bluetooth is on and Motryx has permission (Settings → Permissions).',
      'On Android 11 or older, turn Location on. Android requires it to scan.',
      'Unplug the adapter, wait ten seconds, plug it in and scan again.',
      'Close other apps that might be connected to the adapter. It can only talk to one phone at a time.',
    ],
  },
  {
    id: 'no-data',
    title: 'Connected, but no values',
    steps: [
      'Make sure the ignition is on.',
      'Some cars take a few seconds to answer. Wait for “Checking supported sensors” to finish.',
      'Each car reports its own sensors. A sensor that is missing is not necessarily a fault.',
      'Cars older than about 2001 (petrol) or 2004 (diesel), some imports, electric cars and trucks may not support standard OBD-II.',
    ],
  },
  {
    id: 'drops',
    title: 'Keeps disconnecting',
    steps: [
      'Push the adapter in firmly. A loose fit is the most common cause.',
      'Keep the phone close, and avoid putting it behind metal.',
      'Very cheap adapters can be unreliable. Try another one before suspecting the app.',
    ],
  },
];
