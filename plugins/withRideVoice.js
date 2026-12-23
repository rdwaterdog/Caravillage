// Compiles plugins/ios/RideVoice.swift (the Siri "On my way" / "I'm here" commands) into the iPhone app.
const { IOSConfig, withInfoPlist } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = function withRideVoice(config) {
  config = withInfoPlist(config, (c) => {
    // Other ways Siri may write down the app's name when it hears it.
    c.modResults.INAlternativeAppNames = [{ INAlternativeAppName: 'Cara Village' }, { INAlternativeAppName: 'Car Village' }];
    return c;
  });
  return IOSConfig.XcodeProjectFile.withBuildSourceFile(config, {
    filePath: 'RideVoice.swift',
    contents: fs.readFileSync(path.join(__dirname, 'ios', 'RideVoice.swift'), 'utf8'),
    overwrite: true,
  });
};
