jest.mock(
  '@react-native-async-storage/async-storage',
  () => require('@react-native-async-storage/async-storage/jest'),
);

jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(() => Promise.resolve({ didCancel: true })),
  launchCamera: jest.fn(() => Promise.resolve({ didCancel: true })),
}));

jest.mock('socket.io-client', () => ({
  io: jest.fn(() => ({
    on: jest.fn(),
    off: jest.fn(),
    emit: jest.fn(),
    disconnect: jest.fn(),
    removeAllListeners: jest.fn(),
  })),
}));

jest.mock('react-native-sound', () => {
  const MockSound = jest.fn().mockImplementation((_name, _base, cb) => {
    if (typeof cb === 'function') {
      cb(null);
    }
    return {
      play: jest.fn(onEnd => {
        if (typeof onEnd === 'function') {
          onEnd(true);
        }
      }),
      stop: jest.fn(onStop => {
        if (typeof onStop === 'function') {
          onStop();
        }
      }),
      release: jest.fn(),
      setVolume: jest.fn(),
      setNumberOfLoops: jest.fn(),
    };
  });
  MockSound.MAIN_BUNDLE = '';
  MockSound.setCategory = jest.fn();
  return MockSound;
});

jest.mock('react-native-webrtc', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    RTCView: props => React.createElement(View, props),
    RTCPeerConnection: jest.fn().mockImplementation(() => ({
      addTrack: jest.fn(),
      addEventListener: jest.fn(),
      createOffer: jest.fn(() => Promise.resolve({})),
      createAnswer: jest.fn(() => Promise.resolve({})),
      setLocalDescription: jest.fn(() => Promise.resolve()),
      setRemoteDescription: jest.fn(() => Promise.resolve()),
      addIceCandidate: jest.fn(() => Promise.resolve()),
      close: jest.fn(),
      remoteDescription: null,
      connectionState: 'new',
    })),
    RTCSessionDescription: jest.fn(x => x),
    RTCIceCandidate: jest.fn(x => x),
    MediaStream: jest.fn().mockImplementation(() => ({
      getTracks: () => [],
      getAudioTracks: () => [],
      getVideoTracks: () => [],
      addTrack: jest.fn(),
      toURL: () => '',
    })),
    mediaDevices: {
      getUserMedia: jest.fn(() =>
        Promise.resolve({
          getTracks: () => [],
          getAudioTracks: () => [],
          getVideoTracks: () => [],
          toURL: () => '',
        }),
      ),
      getDisplayMedia: jest.fn(() =>
        Promise.resolve({
          getTracks: () => [],
          getAudioTracks: () => [],
          getVideoTracks: () => [],
          toURL: () => '',
        }),
      ),
    },
  };
});

jest.mock('react-native-incall-manager', () => ({
  __esModule: true,
  default: {
    start: jest.fn(),
    stop: jest.fn(),
    setKeepScreenOn: jest.fn(),
    setSpeakerphoneOn: jest.fn(),
    setForceSpeakerphoneOn: jest.fn(),
  },
}));

jest.mock('react-native-svg', () => {
  const React = require('react');
  const { View } = require('react-native');
  const make = name => props =>
    React.createElement(View, { ...props, accessibilityLabel: name });
  return {
    __esModule: true,
    default: make('Svg'),
    Svg: make('Svg'),
    Path: make('Path'),
    Circle: make('Circle'),
    Rect: make('Rect'),
    Line: make('Line'),
    Polyline: make('Polyline'),
  };
});

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    requestPermission: jest.fn(() => Promise.resolve({ authorizationStatus: 1 })),
    createChannel: jest.fn(() => Promise.resolve('channel')),
    displayNotification: jest.fn(() => Promise.resolve('notif')),
    cancelNotification: jest.fn(() => Promise.resolve()),
    getDisplayedNotifications: jest.fn(() => Promise.resolve([])),
    getInitialNotification: jest.fn(() => Promise.resolve(null)),
    onForegroundEvent: jest.fn(() => jest.fn()),
    onBackgroundEvent: jest.fn(),
    isBatteryOptimizationEnabled: jest.fn(() => Promise.resolve(false)),
    openBatteryOptimizationSettings: jest.fn(() => Promise.resolve()),
    getPowerManagerInfo: jest.fn(() => Promise.resolve({ activity: null })),
    openPowerManagerSettings: jest.fn(() => Promise.resolve()),
  },
  AndroidImportance: { HIGH: 4, DEFAULT: 3 },
  AndroidVisibility: { PUBLIC: 1 },
  AndroidCategory: { MESSAGE: 'msg', SOCIAL: 'social', CALL: 'call' },
  EventType: { PRESS: 1, ACTION_PRESS: 2 },
}));

jest.mock('react-native-audio-recorder-player', () => {
  const MockRecorder = jest.fn().mockImplementation(() => ({
    setSubscriptionDuration: jest.fn(() => Promise.resolve()),
    startRecorder: jest.fn(() => Promise.resolve('file:///tmp/voice.m4a')),
    stopRecorder: jest.fn(() => Promise.resolve('file:///tmp/voice.m4a')),
    addRecordBackListener: jest.fn(),
    removeRecordBackListener: jest.fn(),
    startPlayer: jest.fn(() => Promise.resolve('file:///tmp/voice.m4a')),
    pausePlayer: jest.fn(() => Promise.resolve()),
    resumePlayer: jest.fn(() => Promise.resolve()),
    stopPlayer: jest.fn(() => Promise.resolve()),
    addPlayBackListener: jest.fn(),
    removePlayBackListener: jest.fn(),
  }));
  return {
    __esModule: true,
    default: MockRecorder,
    AudioEncoderAndroidType: { AAC: 3 },
    AudioSourceAndroidType: { MIC: 1 },
    OutputFormatAndroidType: { MPEG_4: 2 },
  };
});
