import config from '../../app.json';
import pkg from '../../package.json';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { excludeIosDatabaseBackup, extractionRules } = require('../../plugins/withLocalDataPrivacy');
it('keeps identity and versions consistent and disables unneeded permissions and backups', () => {
 expect(config.expo.version).toBe(pkg.version);
 expect(config.expo.android.package).toBe('com.motryx.app');
 expect(config.expo.ios.bundleIdentifier).toBe(config.expo.android.package);
 expect(config.expo.android.allowBackup).toBe(false);
 expect(config.expo.android.blockedPermissions).toEqual(expect.arrayContaining(['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE']));
});
it('excludes both SQLite databases before React starts and is idempotent', () => {
 const template = '    let delegate = ReactNativeDelegate()';
 const changed = excludeIosDatabaseBackup(template);
 expect(changed).toContain('values.isExcludedFromBackup = true');
 expect(changed).toContain('appendingPathComponent("SQLite", isDirectory: true)');
 expect(changed.indexOf('setResourceValues')).toBeLessThan(changed.indexOf(template));
 expect(excludeIosDatabaseBackup(changed)).toBe(changed);
 expect(() => excludeIosDatabaseBackup('unrecognized')).toThrow('unsupported AppDelegate');
});

it('excludes Android database and file domains from both cloud backup and device transfer', () => {
 expect(extractionRules).toContain('<cloud-backup>');
 expect(extractionRules).toContain('<device-transfer>');
 expect(extractionRules.match(/domain="database"/g)).toHaveLength(2);
 expect(extractionRules.match(/domain="file"/g)).toHaveLength(2);
 expect(extractionRules.match(/domain="sharedpref"/g)).toHaveLength(2);
});
