// Sets the Android launcher label without changing the native project name (ADR-015: the
// internal codename stays "Crossboard"; users see "Yoinkboard"). Changing expo.name would also
// rename the Gradle project and force Expo to delete and regenerate android/.
const { withStringsXml, AndroidConfig } = require('expo/config-plugins');

module.exports = function withDisplayName(config, { name }) {
  return withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      [{ $: { name: 'app_name', translatable: 'false' }, _: name }],
      cfg.modResults,
    );
    return cfg;
  });
};
