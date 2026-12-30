import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RTCView } from 'react-native-webrtc';
import { useAuth } from '../context/AuthContext';
import { useCall } from '../context/CallContext';
import { Avatar } from './Avatar';
import {
  ExpandSwapIcon,
  FlipCameraIcon,
  MicIcon,
  MicOffIcon,
  PhoneFilledIcon,
  PhoneOffIcon,
  ScreenShareIcon,
  ScreenShareOffIcon,
  SpeakerIcon,
  VideoIcon,
  VideoOffIcon,
} from './Icons';
function formatDuration(totalSec) {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
export function CallModal() {
  const { user } = useAuth();
  const {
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
    acceptIncomingCall,
    declineIncomingCall,
    hangupCall,
    toggleMute,
    toggleVideo,
    toggleScreenShare,
    toggleSpeaker,
    switchCamera,
  } = useCall();
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const [isLocalMain, setIsLocalMain] = useState(false);
  const [pinnedUserId, setPinnedUserId] = useState(null);
  useEffect(() => {
    if (callPhase === 'idle') {
      setIsLocalMain(false);
      setPinnedUserId(null);
    }
  }, [callPhase]);
  useEffect(() => {
    if (callPhase === 'incoming' || callPhase === 'outgoing') {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.18,
            duration: 850,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 850,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }
    pulseAnim.setValue(1);
    return undefined;
  }, [callPhase, pulseAnim]);
  const visible = callPhase !== 'idle';
  if (!visible) {
    return null;
  }
  const currentCall = callPhase === 'incoming' ? incomingCall : activeCall;
  const callType = currentCall?.callType ?? 'audio';
  const isVideoCall = callType === 'video';
  const myId = user?.id ?? 'local';
  const myDisplayStream =
    isScreenSharing && screenStream ? screenStream : localStream;
  const displayName =
    callPhase === 'incoming'
      ? currentCall?.startedByUsername ||
        currentCall?.initiatorUsername ||
        currentCall?.roomName ||
        'Incoming Call'
      : currentCall?.roomName ||
        participants.find(p => p.userId !== user?.id)?.username ||
        'BoomChat Call';
  const remoteParticipants = participants.filter(p => p.userId !== user?.id);
  const remoteEntries = Object.entries(remoteStreams);
  const isGroupCall =
    currentCall?.isDirect === false ||
    participants.length > 2 ||
    remoteEntries.length > 1;
  const primaryRemoteEntry = remoteEntries[0];
  const primaryRemoteParticipant = primaryRemoteEntry
    ? participants.find(p => p.userId === primaryRemoteEntry[0])
    : remoteParticipants[0];
  const remoteHasVideo = Boolean(
    primaryRemoteEntry &&
      (primaryRemoteParticipant?.isScreenSharing ||
        (isVideoCall && !primaryRemoteParticipant?.isVideoOff)),
  );
  const localHasVideo = Boolean(
    myDisplayStream && (isScreenSharing || (isVideoCall && !isVideoOff)),
  );
  const showOneToOnePip =
    callPhase === 'active' &&
    !isGroupCall &&
    (isVideoCall ||
      isScreenSharing ||
      Boolean(primaryRemoteParticipant?.isScreenSharing));
  const mainShowsLocal = isLocalMain;
  const mainStream = mainShowsLocal
    ? localHasVideo
      ? myDisplayStream
      : null
    : remoteHasVideo
    ? primaryRemoteEntry?.[1] ?? null
    : null;
  const mainIsScreenShare = mainShowsLocal
    ? isScreenSharing
    : Boolean(primaryRemoteParticipant?.isScreenSharing);
  const mainMirror = mainShowsLocal && !isScreenSharing && isFrontCamera;
  const pipStream = mainShowsLocal
    ? remoteHasVideo
      ? primaryRemoteEntry?.[1] ?? null
      : null
    : localHasVideo
    ? myDisplayStream
    : null;
  const pipIsScreenShare = mainShowsLocal
    ? Boolean(primaryRemoteParticipant?.isScreenSharing)
    : isScreenSharing;
  const pipMirror = !mainShowsLocal && !isScreenSharing && isFrontCamera;
  const statusText =
    callPhase === 'incoming'
      ? `BoomChat ${isVideoCall ? 'Video' : 'Audio'} Call`
      : callPhase === 'outgoing'
      ? participants.length >= 2
        ? 'Ringing...'
        : 'Calling...'
      : participants.length >= 2
      ? formatDuration(callDurationSec)
      : 'Connecting...';

  // Group tiles unified array (You + remote participants)
  const groupTiles = [
    {
      userId: myId,
      username: 'You',
      isLocal: true,
      isMuted,
      isVideoOff: !localHasVideo,
      isScreenSharing,
      stream: localHasVideo ? myDisplayStream : null,
    },
    ...remoteParticipants.map(peer => {
      const stream = remoteStreams[peer.userId];
      const showVid = Boolean(
        stream && (peer.isScreenSharing || (isVideoCall && !peer.isVideoOff)),
      );
      return {
        userId: peer.userId,
        username: peer.username,
        isLocal: false,
        isMuted: Boolean(peer.isMuted),
        isVideoOff: !showVid,
        isScreenSharing: Boolean(peer.isScreenSharing),
        stream: showVid ? stream : null,
      };
    }),
  ];
  const pinnedTile =
    isGroupCall && pinnedUserId
      ? groupTiles.find(t => t.userId === pinnedUserId) ?? null
      : null;
  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={
        callPhase === 'incoming' ? declineIncomingCall : hangupCall
      }
    >
      <View style={styles.root}>
        {/* Fullscreen 1-to-1 Video Background */}
        {callPhase === 'active' && !isGroupCall && mainStream ? (
          <RTCView
            streamURL={mainStream.toURL()}
            style={StyleSheet.absoluteFill}
            objectFit={mainIsScreenShare ? 'contain' : 'cover'}
            mirror={mainMirror}
            zOrder={0}
          />
        ) : null}

        {/* Outgoing Video / Screen Preview Background */}
        {callPhase === 'outgoing' && localHasVideo && myDisplayStream ? (
          <RTCView
            streamURL={myDisplayStream.toURL()}
            style={StyleSheet.absoluteFill}
            objectFit={isScreenSharing ? 'contain' : 'cover'}
            mirror={isFrontCamera && !isScreenSharing}
            zOrder={0}
          />
        ) : null}

        {/* Group Spotlight Pinned Fullscreen Background */}
        {callPhase === 'active' && isGroupCall && pinnedTile?.stream ? (
          <RTCView
            streamURL={pinnedTile.stream.toURL()}
            style={StyleSheet.absoluteFill}
            objectFit={pinnedTile.isScreenSharing ? 'contain' : 'cover'}
            mirror={
              pinnedTile.isLocal && !pinnedTile.isScreenSharing && isFrontCamera
            }
            zOrder={0}
          />
        ) : null}

        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          {/* Top Info Header */}
          <View style={styles.topHeader}>
            <Text style={styles.encryptedLabel}>End-to-end encrypted</Text>
            <Text style={styles.titleText} numberOfLines={1}>
              {pinnedTile ? pinnedTile.username : displayName}
            </Text>
            <Text style={styles.statusText}>{statusText}</Text>

            {callPhase === 'active' && isScreenSharing ? (
              <View style={styles.sharingBanner}>
                <ScreenShareIcon size={15} color="#FFFFFF" />
                <Text style={styles.sharingBannerText}>
                  You are sharing your screen
                </Text>
                <TouchableOpacity
                  onPress={toggleScreenShare}
                  style={styles.stopSharePill}
                >
                  <Text style={styles.stopShareText}>Stop</Text>
                </TouchableOpacity>
              </View>
            ) : !isGroupCall && primaryRemoteParticipant?.isScreenSharing ? (
              <View style={styles.presentingBadge}>
                <Text style={styles.presentingBadgeText}>Presenting</Text>
              </View>
            ) : pinnedTile?.isScreenSharing ? (
              <View style={styles.presentingBadge}>
                <Text style={styles.presentingBadgeText}>Presenting</Text>
              </View>
            ) : null}
          </View>

          {/* Main Stage */}
          <View style={styles.centerStage}>
            {callPhase === 'incoming' || callPhase === 'outgoing' ? (
              !(callPhase === 'outgoing' && localHasVideo) ? (
                <View style={styles.avatarPulseContainer}>
                  <Animated.View
                    style={[
                      styles.pulseRing,
                      {
                        transform: [
                          {
                            scale: pulseAnim,
                          },
                        ],
                      },
                    ]}
                  />
                  <Avatar
                    name={displayName}
                    colorSeed={currentCall?.roomId || currentCall?.callId}
                    size={112}
                  />
                </View>
              ) : null
            ) : isGroupCall ? (
              pinnedTile ? (
                <TouchableOpacity
                  activeOpacity={1}
                  style={styles.pinnedTapLayer}
                  onPress={() => setPinnedUserId(null)}
                >
                  {!pinnedTile.stream ? (
                    <View style={styles.avatarPulseContainer}>
                      <Avatar
                        name={pinnedTile.username}
                        colorSeed={pinnedTile.userId}
                        size={120}
                      />
                    </View>
                  ) : null}
                  <Text style={styles.unpinHint}>Tap to return to grid</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.groupGrid}>
                  {groupTiles.map(tile => (
                    <TouchableOpacity
                      key={tile.userId}
                      activeOpacity={0.88}
                      onPress={() => setPinnedUserId(tile.userId)}
                      style={styles.groupTile}
                    >
                      {tile.stream ? (
                        <RTCView
                          streamURL={tile.stream.toURL()}
                          style={styles.tileVideo}
                          objectFit={tile.isScreenSharing ? 'contain' : 'cover'}
                          mirror={
                            tile.isLocal &&
                            !tile.isScreenSharing &&
                            isFrontCamera
                          }
                          zOrder={0}
                        />
                      ) : (
                        <View style={styles.tileFallback}>
                          <Avatar
                            name={tile.username}
                            colorSeed={tile.userId}
                            size={64}
                          />
                        </View>
                      )}
                      {tile.isScreenSharing ? (
                        <View style={styles.tilePresentingPill}>
                          <Text style={styles.tilePresentingText}>
                            Presenting
                          </Text>
                        </View>
                      ) : null}
                      <View style={styles.tileFooter}>
                        <Text style={styles.tileName} numberOfLines={1}>
                          {tile.username}
                        </Text>
                        {tile.isMuted ? (
                          <MicOffIcon size={14} color="#F15C6D" />
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )
            ) : !mainStream ? (
              <View style={styles.avatarPulseContainer}>
                <Avatar
                  name={
                    mainShowsLocal
                      ? user?.username || 'You'
                      : primaryRemoteParticipant?.username || displayName
                  }
                  colorSeed={
                    mainShowsLocal
                      ? user?.id
                      : primaryRemoteParticipant?.userId || currentCall?.roomId
                  }
                  size={120}
                />
                {!mainShowsLocal && primaryRemoteParticipant?.isMuted ? (
                  <View style={styles.mutedBadge}>
                    <MicOffIcon size={15} color="#FFFFFF" />
                    <Text style={styles.mutedBadgeText}>Muted</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Group Spotlight Horizontal Thumbnail Strip */}
          {callPhase === 'active' && isGroupCall && pinnedTile ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbStrip}
            >
              {groupTiles
                .filter(t => t.userId !== pinnedTile.userId)
                .map(tile => (
                  <TouchableOpacity
                    key={tile.userId}
                    activeOpacity={0.85}
                    onPress={() => setPinnedUserId(tile.userId)}
                    style={styles.thumbTile}
                  >
                    {tile.stream ? (
                      <RTCView
                        streamURL={tile.stream.toURL()}
                        style={styles.tileVideo}
                        objectFit={tile.isScreenSharing ? 'contain' : 'cover'}
                        mirror={
                          tile.isLocal && !tile.isScreenSharing && isFrontCamera
                        }
                        zOrder={1}
                      />
                    ) : (
                      <View style={styles.tileFallback}>
                        <Avatar
                          name={tile.username}
                          colorSeed={tile.userId}
                          size={38}
                        />
                      </View>
                    )}
                    <View style={styles.thumbFooter}>
                      <Text style={styles.thumbName} numberOfLines={1}>
                        {tile.username}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
            </ScrollView>
          ) : null}

          {/* Tap-to-Swap Corner PiP (1-to-1 Active Call) */}
          {showOneToOnePip ? (
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => setIsLocalMain(prev => !prev)}
              style={styles.pipBox}
              accessibilityLabel="Swap video windows"
            >
              {pipStream ? (
                <RTCView
                  streamURL={pipStream.toURL()}
                  style={styles.pipVideo}
                  objectFit={pipIsScreenShare ? 'contain' : 'cover'}
                  mirror={pipMirror}
                  zOrder={1}
                />
              ) : (
                <View style={styles.pipFallback}>
                  <Avatar
                    name={
                      mainShowsLocal
                        ? primaryRemoteParticipant?.username || displayName
                        : user?.username || 'You'
                    }
                    colorSeed={
                      mainShowsLocal
                        ? primaryRemoteParticipant?.userId
                        : user?.id
                    }
                    size={46}
                  />
                </View>
              )}
              <View style={styles.pipSwapBadge}>
                <ExpandSwapIcon size={12} color="#FFFFFF" />
              </View>
              <View style={styles.pipLabelWrap}>
                <Text style={styles.pipLabel} numberOfLines={1}>
                  {mainShowsLocal
                    ? primaryRemoteParticipant?.username || 'Peer'
                    : isScreenSharing
                    ? 'Screen'
                    : 'You'}
                </Text>
              </View>
            </TouchableOpacity>
          ) : null}

          {/* Bottom Controls */}
          {callPhase === 'incoming' ? (
            <View style={styles.incomingActions}>
              <View style={styles.incomingBtnCol}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={declineIncomingCall}
                  style={[styles.roundCallBtn, styles.declineBtn]}
                  accessibilityLabel="Decline call"
                >
                  <PhoneOffIcon size={28} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.incomingLabel}>Decline</Text>
              </View>

              <View style={styles.incomingBtnCol}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={acceptIncomingCall}
                  style={[styles.roundCallBtn, styles.acceptBtn]}
                  accessibilityLabel="Accept call"
                >
                  <PhoneFilledIcon size={26} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.incomingLabel}>Accept</Text>
              </View>
            </View>
          ) : (
            <View style={styles.controlBar}>
              <TouchableOpacity
                onPress={toggleSpeaker}
                style={[styles.ctrlBtn, isSpeakerOn && styles.ctrlBtnActive]}
                accessibilityLabel="Toggle speaker"
              >
                <SpeakerIcon
                  size={21}
                  color={isSpeakerOn ? '#0B141A' : '#E9EDEF'}
                />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={toggleVideo}
                style={[styles.ctrlBtn, isVideoOff && styles.ctrlBtnActive]}
                accessibilityLabel="Toggle video"
              >
                {isVideoOff ? (
                  <VideoOffIcon size={21} color="#0B141A" />
                ) : (
                  <VideoIcon size={21} color="#E9EDEF" />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={toggleScreenShare}
                style={[
                  styles.ctrlBtn,
                  isScreenSharing && styles.ctrlBtnShareActive,
                ]}
                accessibilityLabel={
                  isScreenSharing ? 'Stop screen share' : 'Share screen'
                }
              >
                {isScreenSharing ? (
                  <ScreenShareOffIcon size={21} color="#FFFFFF" />
                ) : (
                  <ScreenShareIcon size={21} color="#E9EDEF" />
                )}
              </TouchableOpacity>

              {isVideoCall && !isScreenSharing ? (
                <TouchableOpacity
                  onPress={switchCamera}
                  style={styles.ctrlBtn}
                  accessibilityLabel="Flip camera"
                >
                  <FlipCameraIcon size={21} color="#E9EDEF" />
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                onPress={toggleMute}
                style={[styles.ctrlBtn, isMuted && styles.ctrlBtnActive]}
                accessibilityLabel="Toggle mute"
              >
                {isMuted ? (
                  <MicOffIcon size={21} color="#0B141A" />
                ) : (
                  <MicIcon size={21} color="#E9EDEF" />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={hangupCall}
                style={[styles.ctrlBtn, styles.hangupBtn]}
                accessibilityLabel="End call"
              >
                <PhoneOffIcon size={23} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const TILE_WIDTH = Math.floor((SCREEN_WIDTH - 42) / 2);
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B141A',
  },
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 20,
  },
  topHeader: {
    alignItems: 'center',
    marginTop: 14,
    paddingHorizontal: 16,
    gap: 4,
  },
  encryptedLabel: {
    color: 'rgba(233, 237, 239, 0.65)',
    fontSize: 12,
    fontWeight: '500',
  },
  titleText: {
    color: '#E9EDEF',
    fontSize: 24,
    fontWeight: '800',
    marginTop: 2,
    textAlign: 'center',
  },
  statusText: {
    color: '#8696A0',
    fontSize: 15,
    fontWeight: '600',
  },
  sharingBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#005C4B',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  sharingBannerText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  stopSharePill: {
    backgroundColor: '#F15C6D',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  stopShareText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  presentingBadge: {
    marginTop: 6,
    backgroundColor: '#00A884',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 3,
  },
  presentingBadgeText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  centerStage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarPulseContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  pulseRing: {
    position: 'absolute',
    width: 146,
    height: 146,
    borderRadius: 73,
    backgroundColor: 'rgba(0, 168, 132, 0.22)',
  },
  mutedBadge: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(31, 44, 52, 0.9)',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  mutedBadgeText: {
    color: '#E9EDEF',
    fontSize: 13,
    fontWeight: '600',
  },
  pinnedTapLayer: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  unpinHint: {
    position: 'absolute',
    bottom: 8,
    backgroundColor: 'rgba(11, 20, 26, 0.6)',
    color: '#E9EDEF',
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  groupGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
  },
  groupTile: {
    width: TILE_WIDTH,
    height: TILE_WIDTH * 1.16,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#202C33',
    position: 'relative',
  },
  tileVideo: {
    width: '100%',
    height: '100%',
  },
  tileFallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#182229',
  },
  tilePresentingPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#00A884',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  tilePresentingText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  tileFooter: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(11, 20, 26, 0.68)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  tileName: {
    color: '#E9EDEF',
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  thumbStrip: {
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  thumbTile: {
    width: 82,
    height: 108,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#2A3942',
    backgroundColor: '#182229',
    position: 'relative',
  },
  thumbFooter: {
    position: 'absolute',
    left: 4,
    right: 4,
    bottom: 4,
    backgroundColor: 'rgba(11, 20, 26, 0.72)',
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  thumbName: {
    color: '#E9EDEF',
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  pipBox: {
    position: 'absolute',
    right: 16,
    bottom: 106,
    width: 110,
    height: 154,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#2A3942',
    backgroundColor: '#182229',
    zIndex: 10,
    elevation: 10,
  },
  pipVideo: {
    width: '100%',
    height: '100%',
  },
  pipFallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pipSwapBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(11, 20, 26, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 12,
  },
  pipLabelWrap: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: 'rgba(11, 20, 26, 0.65)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    maxWidth: 96,
  },
  pipLabel: {
    color: '#E9EDEF',
    fontSize: 10.5,
    fontWeight: '600',
  },
  incomingActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 28,
    paddingBottom: 24,
  },
  incomingBtnCol: {
    alignItems: 'center',
    gap: 10,
  },
  roundCallBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  acceptBtn: {
    backgroundColor: '#00A884',
  },
  declineBtn: {
    backgroundColor: '#F15C6D',
  },
  incomingLabel: {
    color: '#E9EDEF',
    fontSize: 14,
    fontWeight: '600',
  },
  controlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    backgroundColor: '#1F2C34',
    borderRadius: 34,
    paddingVertical: 11,
    paddingHorizontal: 6,
    marginHorizontal: 2,
    elevation: 8,
  },
  ctrlBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(233, 237, 239, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnActive: {
    backgroundColor: '#E9EDEF',
  },
  ctrlBtnShareActive: {
    backgroundColor: '#00A884',
  },
  hangupBtn: {
    backgroundColor: '#F15C6D',
    width: 48,
    height: 48,
    borderRadius: 24,
  },
});
