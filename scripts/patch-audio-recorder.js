const fs = require('fs');
const path = require('path');

const targetFile = path.join(
  __dirname,
  '..',
  'node_modules',
  'react-native-audio-recorder-player',
  'android',
  'src',
  'main',
  'java',
  'com',
  'dooboolab.audiorecorderplayer',
  'RNAudioRecorderPlayerModule.kt',
);

if (!fs.existsSync(targetFile)) {
  process.exit(0);
}

let content = fs.readFileSync(targetFile, 'utf8');
const updated = content
  .replace(/\(currentActivity\)!!/g, 'reactContext.currentActivity!!')
  .replace(
    /currentActivity!!\.applicationContext/g,
    'reactContext.applicationContext',
  );

if (updated !== content) {
  fs.writeFileSync(targetFile, updated, 'utf8');
  console.log('Patched RNAudioRecorderPlayerModule.kt for React Native 0.89+');
}
