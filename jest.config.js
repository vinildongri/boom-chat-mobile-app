module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/jest.setup.js'],
  transform: {
    '^.+\\.(js|jsx|ts|tsx)$': require.resolve('babel-jest'),
    '^.+\\.(bmp|gif|jpg|jpeg|mp4|png|psd|svg|webp)$': require.resolve(
      '@react-native/jest-preset/jest/assetFileTransformer.js',
    ),
  },
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|@react-navigation|@react-native-async-storage|@notifee|react-native-screens|react-native-safe-area-context|react-native-image-picker|react-native-webrtc|react-native-sound|react-native-svg|react-native-incall-manager|react-native-audio-recorder-player|socket\\.io-client|engine\\.io-client)/)',
  ],
};
