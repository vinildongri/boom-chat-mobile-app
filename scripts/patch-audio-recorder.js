const fs = require('fs');
const path = require('path');

// 1. Patch react-native-audio-recorder-player@3.6.14 for React Native 0.89+
const audioRecorderFile = path.join(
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

if (fs.existsSync(audioRecorderFile)) {
  const content = fs.readFileSync(audioRecorderFile, 'utf8');
  const updated = content
    .replace(/\(currentActivity\)!!/g, 'reactContext.currentActivity!!')
    .replace(
      /currentActivity!!\.applicationContext/g,
      'reactContext.applicationContext',
    );
  if (updated !== content) {
    fs.writeFileSync(audioRecorderFile, updated, 'utf8');
    console.log('Patched RNAudioRecorderPlayerModule.kt for React Native 0.89+');
  }
}

// 2. Patch react-native-image-picker hardcoded compileSdkVersion 35 -> rootProject ext (37)
const imagePickerGradle = path.join(
  __dirname,
  '..',
  'node_modules',
  'react-native-image-picker',
  'android',
  'build.gradle',
);

if (fs.existsSync(imagePickerGradle)) {
  const content = fs.readFileSync(imagePickerGradle, 'utf8');
  const updated = content.replace(
    /compileSdkVersion\s+35\b/,
    "compileSdkVersion safeExtGet('compileSdkVersion', 35)",
  );
  if (updated !== content) {
    fs.writeFileSync(imagePickerGradle, updated, 'utf8');
    console.log(
      'Patched react-native-image-picker build.gradle to use root compileSdkVersion',
    );
  }
}
