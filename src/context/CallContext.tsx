import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, AppState, PermissionsAndroid, Platform } from 'react-native';
import {
  mediaDevices,
  MediaStream,
  RTCIceCandidate,
  RTCPeerConnection,
  RTCSessionDescription,
} from 'react-native-webrtc';
import { apiClient } from '../api/apiClient';
import { ActiveCall, CallParticipant, CallType } from '../types';
import { normalizeActiveCall, normalizeCallParticipant } from '../utils/normalize';
import {
  cancelCallNotification,
  showIncomingCallNotification,
} from '../utils/notifications';
import {
  playCallEndSound,
  startIncomingRingtone,
  startOutgoingRingback,
  stopAllCallSounds,
} from '../utils/sounds';
import { useAuth } from './AuthContext';
import { useSocket } from './SocketContext';

let safeInCallManager: any = null;
try {
  // Optional dependency guarded safely so the app never crashes if unavailable.
  safeInCallManager = require('react-native-incall-manager')?.default ?? null;
} catch {
  safeInCallManager = null;
}

export type CallPhase = 'idle' | 'incoming' | 'outgoing' | 'active';

interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const DEFAULT_ICE_SERVERS: IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface CallContextValue {
  callPhase: CallPhase;
  activeCall: ActiveCall | null;
  incomingCall: ActiveCall | null;
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  participants: CallParticipant[];
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing: boolean;
  isSpeakerOn: boolean;
  isFrontCamera: boolean;
  callDurationSec: number;
  startCall: (roomId: string, callType: CallType, roomName?: string) => Promise<void>;
  joinCall: (call: ActiveCall) => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => void;
  hangupCall: () => void;
  toggleMute: () => void;
  toggleVideo: () => void;
  toggleScreenShare: () => Promise<void>;
  toggleSpeaker: () => void;
  switchCamera: () => void;
}

const CallContext = createContext<CallContextValue | undefined>(undefined);

async function requestCallPermissions(callType: CallType): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  try {
    const perms =
      callType === 'video'
        ? [
            PermissionsAndroid.PERMISSIONS.CAMERA,
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          ]
        : [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];

    const results = await PermissionsAndroid.requestMultiple(perms);
    const audioGranted =
      results[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] ===
      PermissionsAndroid.RESULTS.GRANTED;
    const cameraGranted =
      callType !== 'video' ||
      results[PermissionsAndroid.PERMISSIONS.CAMERA] ===
        PermissionsAndroid.RESULTS.GRANTED;

    if (!audioGranted || !cameraGranted) {
      Alert.alert(
        'Permissions required',
        callType === 'video'
          ? 'BoomChat needs Camera and Microphone permissions to place or join a video call.'
          : 'BoomChat needs Microphone permission to place or join an audio call.',
      );
      return false;
    }
    return true;
  } catch {
    Alert.alert(
      'Permission error',
      'Unable to request camera/microphone permissions.',
    );
    return false;
  }
}

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { emit, emitWithAck, subscribe } = useSocket();

  const [callPhase, setCallPhase] = useState<CallPhase>('idle');
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [incomingCall, setIncomingCall] = useState<ActiveCall | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [participants, setParticipants] = useState<CallParticipant[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [isFrontCamera, setIsFrontCamera] = useState(true);
  const [callDurationSec, setCallDurationSec] = useState(0);

  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, any[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<ActiveCall | null>(null);
  const callPhaseRef = useRef<CallPhase>('idle');
  const isScreenSharingRef = useRef<boolean>(false);
  const iceServersRef = useRef<IceServerConfig[]>(DEFAULT_ICE_SERVERS);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentUserIdRef = useRef<string>('');
  currentUserIdRef.current = user?.id ?? '';

  activeCallRef.current = activeCall;
  callPhaseRef.current = callPhase;
  localStreamRef.current = localStream;
  screenStreamRef.current = screenStream;
  isScreenSharingRef.current = isScreenSharing;

  const stopDurationTimer = useCallback(() => {
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    setCallDurationSec(0);
  }, []);

  const stopInCallAudio = useCallback(() => {
    if (!safeInCallManager) {
      return;
    }
    try {
      safeInCallManager.setKeepScreenOn(false);
      safeInCallManager.stop();
    } catch {
      // Safe no-op if native module unavailable.
    }
  }, []);

  const startInCallAudio = useCallback((callType: CallType) => {
    if (!safeInCallManager) {
      return;
    }
    try {
      safeInCallManager.start({ media: callType });
      safeInCallManager.setKeepScreenOn(true);
      const defaultSpeaker = callType === 'video';
      safeInCallManager.setSpeakerphoneOn(defaultSpeaker);
      setIsSpeakerOn(defaultSpeaker);
    } catch {
      // Safe no-op if native module unavailable.
    }
  }, []);

  const closePeerConnection = useCallback((peerUserId: string) => {
    const pc = peerConnectionsRef.current.get(peerUserId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // Ignore close errors.
      }
      peerConnectionsRef.current.delete(peerUserId);
    }
    pendingIceRef.current.delete(peerUserId);
    setRemoteStreams(prev => {
      if (!prev[peerUserId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[peerUserId];
      return next;
    });
  }, []);

  const cleanupCall = useCallback(
    (playEndedTone = false) => {
      stopAllCallSounds();
      cancelCallNotification();
      stopDurationTimer();
      stopInCallAudio();

      peerConnectionsRef.current.forEach(pc => {
        try {
          pc.close();
        } catch {
          // Ignore close errors.
        }
      });
      peerConnectionsRef.current.clear();
      pendingIceRef.current.clear();

      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach(track => {
          try {
            track.stop();
          } catch {
            // Ignore.
          }
        });
        screenStreamRef.current = null;
      }

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(track => {
          try {
            track.stop();
          } catch {
            // Ignore.
          }
        });
        localStreamRef.current = null;
      }

      setLocalStream(null);
      setScreenStream(null);
      setRemoteStreams({});
      setActiveCall(null);
      setIncomingCall(null);
      setParticipants([]);
      setIsMuted(false);
      setIsVideoOff(false);
      setIsScreenSharing(false);
      setIsFrontCamera(true);
      setCallPhase('idle');

      if (playEndedTone) {
        playCallEndSound();
      }
    },
    [stopDurationTimer, stopInCallAudio],
  );

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      cleanupCall(false);
    };
  }, [cleanupCall]);

  // Start MM:SS timer once participants.length >= 2
  useEffect(() => {
    const shouldRun =
      (callPhase === 'active' || callPhase === 'outgoing') &&
      participants.length >= 2;

    if (shouldRun && !durationTimerRef.current) {
      if (callPhase === 'outgoing') {
        stopAllCallSounds();
        setCallPhase('active');
      }
      durationTimerRef.current = setInterval(() => {
        setCallDurationSec(prev => prev + 1);
      }, 1000);
    } else if (!shouldRun && callPhase === 'idle' && durationTimerRef.current) {
      stopDurationTimer();
    }
  }, [callPhase, participants.length, stopDurationTimer]);

  const fetchIceServers = useCallback(async (): Promise<IceServerConfig[]> => {
    try {
      const data = await apiClient.get<{ iceServers?: IceServerConfig[] }>(
        '/rooms/call/ice-servers',
      );
      if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
        iceServersRef.current = data.iceServers;
        return data.iceServers;
      }
    } catch {
      // Fallback to Google STUN servers.
    }
    return DEFAULT_ICE_SERVERS;
  }, []);

  const acquireLocalStream = useCallback(
    async (callType: CallType): Promise<MediaStream | null> => {
      const granted = await requestCallPermissions(callType);
      if (!granted) {
        return null;
      }
      try {
        const stream = await mediaDevices.getUserMedia({
          audio: true,
          video:
            callType === 'video'
              ? {
                  facingMode: 'user',
                  width: 640,
                  height: 480,
                  frameRate: 24,
                }
              : false,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        setIsMuted(false);
        setIsVideoOff(callType !== 'video');
        setIsFrontCamera(true);
        return stream;
      } catch (err: any) {
        Alert.alert(
          'Media error',
          err?.message || 'Could not access microphone/camera.',
        );
        return null;
      }
    },
    [],
  );

  const flushPendingIceCandidates = useCallback(
    async (peerUserId: string, pc: RTCPeerConnection) => {
      const queued = pendingIceRef.current.get(peerUserId);
      if (!queued || queued.length === 0) {
        return;
      }
      pendingIceRef.current.delete(peerUserId);
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale ICE candidates.
        }
      }
    },
    [],
  );

  const createPeerConnection = useCallback(
    (callId: string, targetUserId: string): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(targetUserId);
      if (existing) {
        return existing;
      }

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
      });

      const stream = localStreamRef.current;
      const activeScreenTrack = screenStreamRef.current?.getVideoTracks()?.[0] ?? null;
      if (stream) {
        stream.getTracks().forEach(track => {
          if (track.kind === 'video' && activeScreenTrack) {
            pc.addTrack(activeScreenTrack, screenStreamRef.current!);
          } else {
            pc.addTrack(track, stream);
          }
        });
      }
      if (
        activeScreenTrack &&
        screenStreamRef.current &&
        !(stream?.getVideoTracks()?.length)
      ) {
        pc.addTrack(activeScreenTrack, screenStreamRef.current);
      }

      pc.addEventListener('icecandidate', (event: any) => {
        if (event?.candidate) {
          emit('call:iceCandidate', {
            callId,
            targetUserId,
            candidate: event.candidate,
          });
        }
      });

      pc.addEventListener('track', (event: any) => {
        const incomingStream: MediaStream | undefined = event?.streams?.[0];
        if (incomingStream) {
          setRemoteStreams(prev => ({
            ...prev,
            [targetUserId]: incomingStream,
          }));
        } else if (event?.track) {
          setRemoteStreams(prev => {
            const current = prev[targetUserId] ?? new MediaStream([]);
            const hasTrack = current
              .getTracks()
              .some(t => t.id === event.track.id);
            if (!hasTrack) {
              current.addTrack(event.track);
            }
            return { ...prev, [targetUserId]: current };
          });
        }
      });

      pc.addEventListener('connectionstatechange', () => {
        if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed'
        ) {
          closePeerConnection(targetUserId);
        }
      });

      peerConnectionsRef.current.set(targetUserId, pc);
      return pc;
    },
    [closePeerConnection, emit],
  );

  const sendOfferToPeer = useCallback(
    async (callId: string, targetUserId: string) => {
      try {
        const pc = createPeerConnection(callId, targetUserId);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: activeCallRef.current?.callType === 'video',
        });
        await pc.setLocalDescription(offer);
        emit('call:offer', {
          callId,
          targetUserId,
          offer,
        });
      } catch {
        // Peer negotiation failure is isolated to that peer.
      }
    },
    [createPeerConnection, emit],
  );

  const upsertParticipant = useCallback((p: CallParticipant) => {
    setParticipants(prev => {
      const idx = prev.findIndex(item => item.userId === p.userId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], ...p };
        return copy;
      }
      return [...prev, p];
    });
  }, []);

  const joinCall = useCallback(
    async (callToJoin: ActiveCall) => {
      if (!callToJoin?.callId && !callToJoin?.roomId) {
        return;
      }
      stopAllCallSounds();
      await fetchIceServers();
      const stream = await acquireLocalStream(callToJoin.callType);
      if (!stream) {
        return;
      }

      startInCallAudio(callToJoin.callType);
      setIncomingCall(null);
      setActiveCall(callToJoin);
      setCallPhase('active');

      try {
        const ack = await emitWithAck<any>('call:join', {
          callId: callToJoin.callId,
          roomId: callToJoin.roomId,
        });
        if (ack && ack.ok === false) {
          Alert.alert('Call unavailable', ack.message || 'Could not join call.');
          cleanupCall(false);
          return;
        }
        const normalized = normalizeActiveCall(ack?.call ?? callToJoin) ?? callToJoin;
        setActiveCall(normalized);
        activeCallRef.current = normalized;

        const existingRaw: any[] = Array.isArray(ack?.existingParticipants)
          ? ack.existingParticipants
          : normalized.participants;
        const normalizedParticipants = normalized.participants.length
          ? normalized.participants
          : (existingRaw
              .map(normalizeCallParticipant)
              .filter(Boolean) as CallParticipant[]);

        setParticipants(normalizedParticipants);
        if (user?.id) {
          upsertParticipant({
            userId: user.id,
            username: user.username,
            isMuted: false,
            isVideoOff: callToJoin.callType !== 'video',
          });
        }

        // Joiner creates RTCPeerConnection and sends call:offer to every peer in existingParticipants
        const targets = existingRaw
          .map(normalizeCallParticipant)
          .filter(
            (p): p is CallParticipant =>
              Boolean(p?.userId) && p!.userId !== currentUserIdRef.current,
          );
        for (const peer of targets) {
          upsertParticipant(peer);
          await sendOfferToPeer(normalized.callId, peer.userId);
        }
      } catch (err: any) {
        Alert.alert(
          'Could not join call',
          err?.message || 'Connection failed.',
        );
        cleanupCall(false);
      }
    },
    [
      acquireLocalStream,
      cleanupCall,
      emitWithAck,
      fetchIceServers,
      sendOfferToPeer,
      startInCallAudio,
      upsertParticipant,
      user?.id,
      user?.username,
    ],
  );

  const startCall = useCallback(
    async (roomId: string, callType: CallType, roomName?: string) => {
      if (callPhaseRef.current !== 'idle') {
        Alert.alert('Call in progress', 'End your current call first.');
        return;
      }

      await fetchIceServers();
      const stream = await acquireLocalStream(callType);
      if (!stream) {
        return;
      }

      startInCallAudio(callType);
      const placeholder: ActiveCall = {
        callId: '',
        roomId,
        roomName,
        callType,
        participants: user?.id
          ? [
              {
                userId: user.id,
                username: user.username,
                isMuted: false,
                isVideoOff: callType !== 'video',
              },
            ]
          : [],
        participantCount: 1,
      };
      setActiveCall(placeholder);
      setParticipants(placeholder.participants);
      setCallPhase('outgoing');
      startOutgoingRingback();

      try {
        const ack = await emitWithAck<any>('call:start', { roomId, callType });
        if (ack && ack.ok === false) {
          stopAllCallSounds();
          Alert.alert(
            'Call failed',
            ack.message || 'Could not start the call.',
          );
          cleanupCall(false);
          return;
        }
        const serverCall = normalizeActiveCall(ack?.call);
        if (serverCall) {
          const merged: ActiveCall = {
            ...serverCall,
            roomName: serverCall.roomName || roomName,
          };
          setActiveCall(merged);
          activeCallRef.current = merged;

          if (ack?.alreadyActive) {
            stopAllCallSounds();
            await joinCall(merged);
            return;
          }
          if (merged.participants.length > 0) {
            setParticipants(merged.participants);
          }
          if (merged.participants.length >= 2) {
            stopAllCallSounds();
            setCallPhase('active');
          }
        }
      } catch (err: any) {
        stopAllCallSounds();
        Alert.alert('Call failed', err?.message || 'Unable to reach server.');
        cleanupCall(false);
      }
    },
    [
      acquireLocalStream,
      cleanupCall,
      emitWithAck,
      fetchIceServers,
      joinCall,
      startInCallAudio,
      user?.id,
      user?.username,
    ],
  );

  const acceptIncomingCall = useCallback(async () => {
    const incoming = incomingCall;
    if (!incoming) {
      return;
    }
    stopAllCallSounds();
    cancelCallNotification(incoming.callId);
    await joinCall(incoming);
  }, [incomingCall, joinCall]);

  const declineIncomingCall = useCallback(() => {
    const incoming = incomingCall;
    stopAllCallSounds();
    cancelCallNotification(incoming?.callId);
    if (incoming?.callId) {
      emit('call:decline', { callId: incoming.callId });
    }
    setIncomingCall(null);
    setCallPhase('idle');
    playCallEndSound();
  }, [emit, incomingCall]);

  const hangupCall = useCallback(() => {
    const current = activeCallRef.current;
    if (current?.callId) {
      emit('call:leave', { callId: current.callId });
    }
    cleanupCall(true);
  }, [cleanupCall, emit]);

  const toggleMute = useCallback(() => {
    setIsMuted(prev => {
      const next = !prev;
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach(track => {
          track.enabled = !next;
        });
      }
      const callId = activeCallRef.current?.callId;
      if (callId) {
        emit('call:mediaState', { callId, isMuted: next });
      }
      if (currentUserIdRef.current) {
        setParticipants(list =>
          list.map(p =>
            p.userId === currentUserIdRef.current
              ? { ...p, isMuted: next }
              : p,
          ),
        );
      }
      return next;
    });
  }, [emit]);

  const toggleVideo = useCallback(() => {
    setIsVideoOff(prev => {
      const next = !prev;
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach(track => {
          track.enabled = !next;
        });
      }
      const callId = activeCallRef.current?.callId;
      if (callId) {
        emit('call:mediaState', { callId, isVideoOff: next });
      }
      if (currentUserIdRef.current) {
        setParticipants(list =>
          list.map(p =>
            p.userId === currentUserIdRef.current
              ? { ...p, isVideoOff: next }
              : p,
          ),
        );
      }
      return next;
    });
  }, [emit]);

  const toggleSpeaker = useCallback(() => {
    setIsSpeakerOn(prev => {
      const next = !prev;
      if (safeInCallManager) {
        try {
          safeInCallManager.setSpeakerphoneOn(next);
          safeInCallManager.setForceSpeakerphoneOn(next);
        } catch {
          // Safe fallback.
        }
      }
      return next;
    });
  }, []);

  const replaceOutgoingVideoTrack = useCallback(
    async (nextTrack: any | null, fallbackStream?: MediaStream | null) => {
      const promises: Promise<any>[] = [];
      peerConnectionsRef.current.forEach(pc => {
        try {
          const senders =
            typeof (pc as any).getSenders === 'function'
              ? (pc as any).getSenders()
              : [];
          const videoSender = senders.find(
            (s: any) => s?.track?.kind === 'video',
          );
          if (videoSender && typeof videoSender.replaceTrack === 'function') {
            promises.push(videoSender.replaceTrack(nextTrack));
          } else if (nextTrack && fallbackStream) {
            pc.addTrack(nextTrack, fallbackStream);
          }
        } catch {
          // Isolate per-peer errors.
        }
      });
      await Promise.allSettled(promises);
    },
    [],
  );

  const stopScreenShare = useCallback(async () => {
    const activeScreen = screenStreamRef.current;
    screenStreamRef.current = null;
    if (activeScreen) {
      activeScreen.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {
          // Ignore.
        }
      });
    }
    setScreenStream(null);
    setIsScreenSharing(false);
    isScreenSharingRef.current = false;

    const cameraTrack = localStreamRef.current?.getVideoTracks()?.[0] ?? null;
    await replaceOutgoingVideoTrack(cameraTrack, localStreamRef.current);

    const callId = activeCallRef.current?.callId;
    if (callId) {
      emit('call:mediaState', { callId, isScreenSharing: false });
    }
    if (currentUserIdRef.current) {
      setParticipants(list =>
        list.map(p =>
          p.userId === currentUserIdRef.current
            ? { ...p, isScreenSharing: false }
            : p,
        ),
      );
    }
  }, [emit, replaceOutgoingVideoTrack]);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharingRef.current) {
      await stopScreenShare();
      return;
    }
    if (typeof (mediaDevices as any).getDisplayMedia !== 'function') {
      Alert.alert(
        'Screen share unavailable',
        'Your device or build does not support screen sharing.',
      );
      return;
    }
    try {
      const displayStream: MediaStream = await mediaDevices.getDisplayMedia({
        android: {
          createConfigForDefaultDisplay: true,
        },
      });
      const screenTrack = displayStream.getVideoTracks()?.[0];
      if (!screenTrack) {
        displayStream.getTracks().forEach(t => t.stop());
        return;
      }

      // Restore camera cleanly when user stops sharing from Android notification bar
      const onEnded = () => {
        if (isScreenSharingRef.current) {
          stopScreenShare();
        }
      };
      (screenTrack as any).onended = onEnded;
      if (typeof (screenTrack as any).addEventListener === 'function') {
        (screenTrack as any).addEventListener('ended', onEnded);
      }

      screenStreamRef.current = displayStream;
      setScreenStream(displayStream);
      setIsScreenSharing(true);
      isScreenSharingRef.current = true;
      setIsVideoOff(false);

      await replaceOutgoingVideoTrack(screenTrack, displayStream);

      const callId = activeCallRef.current?.callId;
      if (callId) {
        emit('call:mediaState', {
          callId,
          isScreenSharing: true,
          isVideoOff: false,
        });
      }
      if (currentUserIdRef.current) {
        setParticipants(list =>
          list.map(p =>
            p.userId === currentUserIdRef.current
              ? { ...p, isScreenSharing: true, isVideoOff: false }
              : p,
          ),
        );
      }
    } catch (err: any) {
      if (
        err?.name !== 'NotAllowedError' &&
        err?.message?.toLowerCase?.()?.indexOf('denied') === -1 &&
        err?.message?.toLowerCase?.()?.indexOf('cancel') === -1
      ) {
        Alert.alert(
          'Screen share failed',
          err?.message || 'Unable to start screen sharing on this device.',
        );
      }
    }
  }, [emit, replaceOutgoingVideoTrack, stopScreenShare]);

  const switchCamera = useCallback(() => {
    if (isScreenSharingRef.current) {
      return;
    }
    const videoTracks = localStreamRef.current?.getVideoTracks() ?? [];
    videoTracks.forEach((track: any) => {
      if (typeof track._switchCamera === 'function') {
        try {
          track._switchCamera();
        } catch {
          // Ignore camera switch failures.
        }
      }
    });
    setIsFrontCamera(prev => !prev);
  }, []);

  // Global Socket listeners for all call signaling events
  useEffect(() => {
    const unsubs = [
      subscribe('call:incoming', payload => {
        const call = normalizeActiveCall(payload?.call ?? payload);
        if (!call) {
          return;
        }
        const callerId = call.startedBy || call.initiatorId || '';
        if (callerId && callerId === currentUserIdRef.current) {
          return;
        }
        if (callPhaseRef.current !== 'idle') {
          return;
        }
        setIncomingCall(call);
        setCallPhase('incoming');
        startIncomingRingtone();
        if (AppState.currentState !== 'active') {
          showIncomingCallNotification({
            callId: call.callId,
            roomId: call.roomId,
            callerName:
              call.startedByUsername ||
              call.initiatorUsername ||
              call.roomName ||
              'Incoming Call',
            callType: call.callType,
          });
        }
      }),

      subscribe('call:participantJoined', payload => {
        const callId = String(payload?.callId ?? payload?.call?.callId ?? '');
        const current = activeCallRef.current;
        if (!current || (callId && current.callId && callId !== current.callId)) {
          return;
        }
        const joinedUser = normalizeCallParticipant(
          payload?.participant ?? payload?.user ?? payload,
        );
        if (joinedUser && joinedUser.userId !== currentUserIdRef.current) {
          stopAllCallSounds();
          setCallPhase('active');
          upsertParticipant(joinedUser);
        }
      }),

      subscribe('call:participantLeft', payload => {
        const callId = String(payload?.callId ?? '');
        const current = activeCallRef.current;
        if (!current || (callId && current.callId && callId !== current.callId)) {
          return;
        }
        const leftId = String(
          payload?.userId ?? payload?.participant?.userId ?? '',
        );
        if (leftId) {
          closePeerConnection(leftId);
          setParticipants(prev => prev.filter(p => p.userId !== leftId));
        }
      }),

      subscribe('call:mediaStateUpdated', payload => {
        const callId = String(payload?.callId ?? '');
        const current = activeCallRef.current;
        if (!current || (callId && current.callId && callId !== current.callId)) {
          return;
        }
        const targetId = String(payload?.userId ?? '');
        if (!targetId) {
          return;
        }
        setParticipants(prev =>
          prev.map(p =>
            p.userId === targetId
              ? {
                  ...p,
                  isMuted:
                    typeof payload.isMuted === 'boolean'
                      ? payload.isMuted
                      : p.isMuted,
                  isVideoOff:
                    typeof payload.isVideoOff === 'boolean'
                      ? payload.isVideoOff
                      : p.isVideoOff,
                  isScreenSharing:
                    typeof payload.isScreenSharing === 'boolean'
                      ? payload.isScreenSharing
                      : p.isScreenSharing,
                }
              : p,
          ),
        );
      }),

      subscribe('call:offer', async payload => {
        const callId = String(payload?.callId ?? '');
        const fromUserId = String(
          payload?.fromUserId ?? payload?.senderUserId ?? payload?.userId ?? '',
        );
        const offer = payload?.offer;
        if (!callId || !fromUserId || !offer) {
          return;
        }
        const current = activeCallRef.current;
        if (!current || (current.callId && current.callId !== callId)) {
          return;
        }
        try {
          stopAllCallSounds();
          setCallPhase('active');
          const pc = createPeerConnection(callId, fromUserId);
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          await flushPendingIceCandidates(fromUserId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          emit('call:answer', {
            callId,
            targetUserId: fromUserId,
            answer,
          });
        } catch {
          // Ignore malformed/stale SDP offers.
        }
      }),

      subscribe('call:answer', async payload => {
        const callId = String(payload?.callId ?? '');
        const fromUserId = String(
          payload?.fromUserId ?? payload?.senderUserId ?? payload?.userId ?? '',
        );
        const answer = payload?.answer;
        if (!callId || !fromUserId || !answer) {
          return;
        }
        const pc = peerConnectionsRef.current.get(fromUserId);
        if (!pc) {
          return;
        }
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          await flushPendingIceCandidates(fromUserId, pc);
        } catch {
          // Ignore stale SDP answers.
        }
      }),

      subscribe('call:iceCandidate', async payload => {
        const fromUserId = String(
          payload?.fromUserId ?? payload?.senderUserId ?? payload?.userId ?? '',
        );
        const candidate = payload?.candidate;
        if (!fromUserId || !candidate) {
          return;
        }
        const pc = peerConnectionsRef.current.get(fromUserId);
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch {
            // Ignore stale candidates.
          }
        } else {
          const list = pendingIceRef.current.get(fromUserId) ?? [];
          list.push(candidate);
          pendingIceRef.current.set(fromUserId, list);
        }
      }),

      subscribe('call:declined', payload => {
        const callId = String(payload?.callId ?? '');
        const current = activeCallRef.current;
        if (
          current &&
          (!callId || !current.callId || current.callId === callId) &&
          callPhaseRef.current === 'outgoing'
        ) {
          cleanupCall(true);
        }
      }),

      subscribe('call:ended', payload => {
        const callId = String(payload?.callId ?? '');
        const current = activeCallRef.current;
        const incoming = incomingCall;
        const matchesActive = Boolean(
          current && (!callId || !current.callId || current.callId === callId),
        );
        const matchesIncoming = Boolean(
          incoming && (!callId || incoming.callId === callId),
        );
        if (matchesActive || matchesIncoming) {
          cleanupCall(true);
        }
      }),
    ];

    return () => {
      unsubs.forEach(fn => fn());
    };
  }, [
    cleanupCall,
    closePeerConnection,
    createPeerConnection,
    emit,
    flushPendingIceCandidates,
    incomingCall,
    subscribe,
    upsertParticipant,
  ]);

  const value = useMemo<CallContextValue>(
    () => ({
      callPhase,
      activeCall,
      incomingCall,
      localStream,
      screenStream,
      remoteStreams,
      participants,
      isMuted,
      isVideoOff,
      isScreenSharing,
      isSpeakerOn,
      isFrontCamera,
      callDurationSec,
      startCall,
      joinCall,
      acceptIncomingCall,
      declineIncomingCall,
      hangupCall,
      toggleMute,
      toggleVideo,
      toggleScreenShare,
      toggleSpeaker,
      switchCamera,
    }),
    [
      callPhase,
      activeCall,
      incomingCall,
      localStream,
      screenStream,
      remoteStreams,
      participants,
      isMuted,
      isVideoOff,
      isScreenSharing,
      isSpeakerOn,
      isFrontCamera,
      callDurationSec,
      startCall,
      joinCall,
      acceptIncomingCall,
      declineIncomingCall,
      hangupCall,
      toggleMute,
      toggleVideo,
      toggleScreenShare,
      toggleSpeaker,
      switchCamera,
    ],
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall(): CallContextValue {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error('useCall must be used within CallProvider');
  }
  return ctx;
}
