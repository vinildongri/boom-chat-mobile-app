import { Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Sound from 'react-native-sound';
import { STORAGE_KEYS } from '../config';

try {
  Sound.setCategory('Playback', true);
} catch {
  // Ignore on platforms/mocks without audio session support.
}

let soundEnabled = true;
let hydrated = false;
const listeners = new Set<(enabled: boolean) => void>();

let incomingRingtone: Sound | null = null;
let outgoingRingback: Sound | null = null;

function notifyListeners() {
  listeners.forEach(fn => {
    try {
      fn(soundEnabled);
    } catch {
      // Ignore individual subscriber errors.
    }
  });
}

export async function hydrateSoundPreference(): Promise<boolean> {
  if (hydrated) {
    return soundEnabled;
  }
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEYS.SOUND_ENABLED);
    if (saved === 'false') {
      soundEnabled = false;
    } else if (saved === 'true') {
      soundEnabled = true;
    }
  } catch {
    // Keep default enabled=true.
  } finally {
    hydrated = true;
    notifyListeners();
  }
  return soundEnabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export async function setSoundEnabled(next: boolean): Promise<void> {
  soundEnabled = next;
  hydrated = true;
  if (!next) {
    stopAllCallSounds();
  }
  notifyListeners();
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.SOUND_ENABLED, next ? 'true' : 'false');
  } catch {
    // Ignore storage write errors.
  }
}

export function subscribeSoundPreference(
  listener: (enabled: boolean) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function playOneShot(filename: string, vibrateMs = 0, ignorePreference = false) {
  if (!ignorePreference && !soundEnabled) {
    return;
  }
  if (vibrateMs > 0) {
    try {
      Vibration.vibrate(vibrateMs);
    } catch {
      // Ignore vibration failures.
    }
  }
  try {
    const clip = new Sound(filename, Sound.MAIN_BUNDLE, error => {
      if (error) {
        clip.release();
        return;
      }
      clip.setVolume(0.9);
      clip.play(() => {
        clip.release();
      });
    });
  } catch {
    // Never crash UI if audio module fails.
  }
}

export function playMessageSound(): void {
  playOneShot('msg_notify.wav', 40);
}

export function playRequestSound(): void {
  playOneShot('req_notify.wav', 60);
}

export function playCallEndSound(): void {
  playOneShot('call_end.wav', 45);
}

export function playTestSound(): void {
  playOneShot('msg_notify.wav', 40, true);
}

export function startIncomingRingtone(): void {
  stopAllCallSounds();
  if (!soundEnabled) {
    return;
  }
  try {
    Vibration.vibrate([0, 800, 1000], true);
  } catch {
    // Ignore vibration errors.
  }
  try {
    const sound = new Sound('ringtone_in.wav', Sound.MAIN_BUNDLE, error => {
      if (error || incomingRingtone !== sound) {
        sound.release();
        return;
      }
      sound.setNumberOfLoops(-1);
      sound.setVolume(1.0);
      sound.play();
    });
    incomingRingtone = sound;
  } catch {
    // Keep app safe if sound playback fails.
  }
}

export function startOutgoingRingback(): void {
  stopAllCallSounds();
  if (!soundEnabled) {
    return;
  }
  try {
    const sound = new Sound('ringback_out.wav', Sound.MAIN_BUNDLE, error => {
      if (error || outgoingRingback !== sound) {
        sound.release();
        return;
      }
      sound.setNumberOfLoops(-1);
      sound.setVolume(0.85);
      sound.play();
    });
    outgoingRingback = sound;
  } catch {
    // Keep app safe if sound playback fails.
  }
}

export function stopAllCallSounds(): void {
  try {
    Vibration.cancel();
  } catch {
    // Ignore.
  }
  if (incomingRingtone) {
    const s = incomingRingtone;
    incomingRingtone = null;
    try {
      s.stop(() => s.release());
    } catch {
      try {
        s.release();
      } catch {
        // Ignore.
      }
    }
  }
  if (outgoingRingback) {
    const s = outgoingRingback;
    outgoingRingback = null;
    try {
      s.stop(() => s.release());
    } catch {
      try {
        s.release();
      } catch {
        // Ignore.
      }
    }
  }
}
