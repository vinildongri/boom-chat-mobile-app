import { PermissionsAndroid, Platform } from 'react-native';
import AudioRecorderPlayer, {
  AudioEncoderAndroidType,
  AudioSourceAndroidType,
  OutputFormatAndroidType,
} from 'react-native-audio-recorder-player';

export interface VoicePlaybackState {
  messageId: string | null;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
}

const audioRecorderPlayer = new AudioRecorderPlayer();
audioRecorderPlayer.setSubscriptionDuration(0.15).catch(() => {});

let currentPlayingId: string | null = null;
let currentIsPlaying = false;
let currentPositionMs = 0;
let currentDurationMs = 0;
const playbackListeners = new Set<(state: VoicePlaybackState) => void>();

function emitPlaybackState() {
  const snapshot: VoicePlaybackState = {
    messageId: currentPlayingId,
    isPlaying: currentIsPlaying,
    positionMs: currentPositionMs,
    durationMs: currentDurationMs,
  };
  playbackListeners.forEach(fn => {
    try {
      fn(snapshot);
    } catch {
      // Ignore individual subscriber errors.
    }
  });
}

export function subscribeVoicePlayback(
  listener: (state: VoicePlaybackState) => void,
): () => void {
  playbackListeners.add(listener);
  listener({
    messageId: currentPlayingId,
    isPlaying: currentIsPlaying,
    positionMs: currentPositionMs,
    durationMs: currentDurationMs,
  });
  return () => {
    playbackListeners.delete(listener);
  };
}

export function formatVoiceDuration(totalSeconds?: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export async function requestMicPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  try {
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      {
        title: 'Microphone permission',
        message: 'BoomChat needs microphone access to record voice messages.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      },
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export async function startVoiceRecording(
  onProgress: (elapsedMs: number) => void,
): Promise<string> {
  // Stop any playing voice message while recording
  await stopVoicePlayback();

  const uri = await audioRecorderPlayer.startRecorder(undefined, {
    AudioEncoderAndroid: AudioEncoderAndroidType.AAC,
    AudioSourceAndroid: AudioSourceAndroidType.MIC,
    OutputFormatAndroid: OutputFormatAndroidType.MPEG_4,
    AudioEncodingBitRateAndroid: 64000,
    AudioSamplingRateAndroid: 44100,
    AudioChannelsAndroid: 1,
  });

  audioRecorderPlayer.removeRecordBackListener();
  audioRecorderPlayer.addRecordBackListener(e => {
    onProgress(Math.max(0, e.currentPosition || 0));
  });

  return uri;
}

export async function stopVoiceRecording(): Promise<string> {
  try {
    const result = await audioRecorderPlayer.stopRecorder();
    return result;
  } finally {
    audioRecorderPlayer.removeRecordBackListener();
  }
}

export async function stopVoicePlayback(): Promise<void> {
  audioRecorderPlayer.removePlayBackListener();
  try {
    if (currentPlayingId) {
      await audioRecorderPlayer.stopPlayer();
    }
  } catch {
    // Ignore stop errors if already stopped.
  }
  currentPlayingId = null;
  currentIsPlaying = false;
  currentPositionMs = 0;
  currentDurationMs = 0;
  emitPlaybackState();
}

export async function toggleVoicePlayback(
  messageId: string,
  audioUrl: string,
  fallbackDurationSec = 0,
): Promise<void> {
  if (!audioUrl) {
    return;
  }

  // Same message: toggle pause / resume
  if (currentPlayingId === messageId) {
    try {
      if (currentIsPlaying) {
        await audioRecorderPlayer.pausePlayer();
        currentIsPlaying = false;
        emitPlaybackState();
      } else {
        await audioRecorderPlayer.resumePlayer();
        currentIsPlaying = true;
        emitPlaybackState();
      }
    } catch {
      await stopVoicePlayback();
    }
    return;
  }

  // Different message: auto-stop previous one first so only ONE plays at a time
  if (currentPlayingId) {
    await stopVoicePlayback();
  }

  currentPlayingId = messageId;
  currentIsPlaying = true;
  currentPositionMs = 0;
  currentDurationMs = Math.max(0, fallbackDurationSec * 1000);
  emitPlaybackState();

  try {
    audioRecorderPlayer.removePlayBackListener();
    audioRecorderPlayer.addPlayBackListener(e => {
      if (currentPlayingId !== messageId) {
        return;
      }
      currentPositionMs = Math.max(0, e.currentPosition || 0);
      if (e.duration && e.duration > 0) {
        currentDurationMs = e.duration;
      }
      if (
        e.isFinished ||
        (currentDurationMs > 0 && currentPositionMs >= currentDurationMs - 80)
      ) {
        stopVoicePlayback();
        return;
      }
      emitPlaybackState();
    });

    await audioRecorderPlayer.startPlayer(audioUrl);
  } catch {
    await stopVoicePlayback();
  }
}
