const { withAppDelegate, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const fs = require('node:fs/promises');
const path = require('node:path');
const domains = ['root', 'file', 'database', 'sharedpref', 'external', 'device_root', 'device_file', 'device_database', 'device_sharedpref'];
const exclusions = domains.map(domain => `    <exclude domain="${domain}" path="." />`).join('\n');
const extractionRules = `<data-extraction-rules>\n  <cloud-backup>\n${exclusions}\n  </cloud-backup>\n  <device-transfer>\n${exclusions}\n  </device-transfer>\n</data-extraction-rules>\n`;

const marker = '// Motryx: exclude local databases from OS backup';
function excludeIosDatabaseBackup(contents) {
  if (contents.includes(marker)) return contents;
  const anchor = '    let delegate = ReactNativeDelegate()';
  if (!contents.includes(anchor)) throw new Error('Motryx privacy plugin: unsupported AppDelegate template');
  return contents.replace(anchor, `    ${marker}
    do {
      var databaseDirectory = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("SQLite", isDirectory: true)
      try FileManager.default.createDirectory(at: databaseDirectory, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try databaseDirectory.setResourceValues(values)
    } catch {
      // Do not open the database if its local-only storage policy cannot be applied.
      fatalError("Motryx could not protect local database storage from backup")
    }
${anchor}`);
}

module.exports = function withLocalDataPrivacy(config) {
  config = withAppDelegate(config, mod => {
    if (mod.modResults.language !== 'swift') throw new Error('Motryx privacy plugin requires the SDK 58 Swift AppDelegate');
    mod.modResults.contents = excludeIosDatabaseBackup(mod.modResults.contents);
    return mod;
  });
  config = withAndroidManifest(config, mod => {
    const application = mod.modResults.manifest.application[0];
    application.$['android:allowBackup'] = 'false';
    application.$['android:fullBackupContent'] = 'false';
    application.$['android:dataExtractionRules'] = '@xml/motryx_data_extraction_rules';
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const directory = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, 'motryx_data_extraction_rules.xml'), extractionRules);
    return mod;
  }]);
};
module.exports.excludeIosDatabaseBackup = excludeIosDatabaseBackup;
module.exports.extractionRules = extractionRules;
