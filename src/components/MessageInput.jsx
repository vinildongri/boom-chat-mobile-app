import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { QUICK_REACTIONS } from '../config';
import { useTheme } from '../context/ThemeContext';
import {
  formatVoiceDuration,
  requestMicPermission,
  startVoiceRecording,
  stopVoiceRecording,
} from '../utils/voiceAudio';
import {
  AttachIcon,
  CheckIcon,
  CloseIcon,
  MicIcon,
  SendIcon,
  SmileIcon,
  TrashIcon,
} from './Icons';
const EXTRA_EMOJIS = ['😊', '🔥', '🎉', '😎', '💯', '🤝'];
export function MessageInput({
  disabled = false,
  disabledReason,
  replyTo,
  editingMessage,
  uploadingMedia = false,
  onCancelReply,
  onCancelEdit,
  onSend,
  onSaveEdit,
  onTypingChange,
  onSendMedia,
}) {
  const { colors, isDark } = useTheme();
  const [text, setText] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [validationError, setValidationError] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedMs, setRecordElapsedMs] = useState(0);
  const recPulse = useRef(new Animated.Value(1)).current;
  const isRecordingRef = useRef(false);
  isRecordingRef.current = isRecording;
  const inputRef = useRef(null);
  const typingTimerRef = useRef(null);
  const isTypingRef = useRef(false);
  useEffect(() => {
    if (isRecording) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(recPulse, {
            toValue: 0.35,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(recPulse, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }
    recPulse.setValue(1);
    return undefined;
  }, [isRecording, recPulse]);
  useEffect(() => {
    return () => {
      if (isRecordingRef.current) {
        stopVoiceRecording().catch(() => {});
      }
    };
  }, []);
  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.text || '');
      setValidationError(null);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [editingMessage]);
  useEffect(() => {
    if (replyTo) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [replyTo]);
  const stopTyping = useCallback(() => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange(false);
    }
  }, [onTypingChange]);
  useEffect(() => () => stopTyping(), [stopTyping]);
  const handleChangeText = value => {
    setText(value);
    if (validationError && value.trim()) {
      setValidationError(null);
    }
    if (disabled || editingMessage) {
      return;
    }
    if (value.trim().length > 0) {
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        onTypingChange(true);
      }
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      typingTimerRef.current = setTimeout(() => {
        isTypingRef.current = false;
        onTypingChange(false);
      }, 2200);
    } else {
      stopTyping();
    }
  };
  const handleAppendEmoji = emoji => {
    handleChangeText(`${text}${emoji}`);
  };
  const handleSubmit = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setValidationError('Type a message before sending.');
      return;
    }
    setValidationError(null);
    setEmojiOpen(false);
    stopTyping();
    if (editingMessage) {
      await onSaveEdit(editingMessage.id, trimmed);
      setText('');
      return;
    }
    const sent = await onSend(trimmed);
    if (sent !== false) {
      setText('');
    }
  };
  const handlePickedAsset = async asset => {
    if (!asset?.uri) {
      return;
    }
    const mimeType =
      asset.type ||
      (asset.uri.toLowerCase().endsWith('.mp4') ? 'video/mp4' : 'image/jpeg');
    const extension = mimeType.includes('video') ? 'mp4' : 'jpg';
    const media = {
      uri: asset.uri,
      name: asset.fileName || `boomchat-${Date.now()}.${extension}`,
      type: mimeType,
    };
    const caption = text.trim();
    setText('');
    setEmojiOpen(false);
    stopTyping();
    await onSendMedia(media, caption);
  };
  const pickMedia = async source => {
    setPickerOpen(false);
    try {
      const response =
        source === 'library-photo'
          ? await launchImageLibrary({
              mediaType: 'photo',
              quality: 0.8,
              selectionLimit: 1,
            })
          : source === 'library-video'
          ? await launchImageLibrary({
              mediaType: 'video',
              selectionLimit: 1,
            })
          : source === 'camera-photo'
          ? await launchCamera({
              mediaType: 'photo',
              quality: 0.8,
            })
          : await launchCamera({
              mediaType: 'video',
              videoQuality: 'medium',
            });
      if (response.didCancel) {
        return;
      }
      if (response.errorCode) {
        Alert.alert(
          'Media unavailable',
          response.errorMessage || 'Could not access camera or gallery.',
        );
        return;
      }
      const asset = response.assets?.[0];
      await handlePickedAsset(asset);
    } catch {
      Alert.alert('Media error', 'Failed to pick media from your device.');
    }
  };
  const handleStartRecording = async () => {
    if (uploadingMedia || editingMessage) {
      return;
    }
    const granted = await requestMicPermission();
    if (!granted) {
      Alert.alert(
        'Microphone permission required',
        'Allow Microphone access to record and send voice messages.',
      );
      return;
    }
    try {
      stopTyping();
      setEmojiOpen(false);
      setValidationError(null);
      setRecordElapsedMs(0);
      setIsRecording(true);
      await startVoiceRecording(elapsedMs => {
        setRecordElapsedMs(elapsedMs);
      });
    } catch (err) {
      setIsRecording(false);
      setRecordElapsedMs(0);
      Alert.alert(
        'Recording failed',
        err?.message || 'Unable to start audio recording.',
      );
    }
  };
  const handleCancelRecording = async () => {
    setIsRecording(false);
    setRecordElapsedMs(0);
    try {
      await stopVoiceRecording();
    } catch {
      // Ignore cancel errors.
    }
  };
  const handleSendRecording = async () => {
    const durationSec = Math.max(1, Math.round(recordElapsedMs / 1000));
    setIsRecording(false);
    setRecordElapsedMs(0);
    try {
      const uri = await stopVoiceRecording();
      if (!uri || uri === 'Already stopped') {
        return;
      }
      const normalizedUri =
        uri.startsWith('file://') || uri.startsWith('content://')
          ? uri
          : `file://${uri}`;
      await onSendMedia(
        {
          uri: normalizedUri,
          name: `voice-${Date.now()}.m4a`,
          type: 'audio/mp4',
          duration: durationSec,
        },
        '',
      );
    } catch (err) {
      Alert.alert(
        'Voice message failed',
        err?.message || 'Could not send voice message.',
      );
    }
  };
  if (disabled) {
    return (
      <View
        style={[
          styles.disabledContainer,
          {
            backgroundColor: colors.chatBackground,
          },
        ]}
      >
        <View
          style={[
            styles.disabledPill,
            {
              backgroundColor: colors.surface,
            },
          ]}
        >
          <Text
            style={[
              styles.disabledText,
              {
                color: colors.textSecondary,
              },
            ]}
          >
            {disabledReason || 'You cannot send messages in this conversation.'}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View
      style={[
        styles.outer,
        {
          backgroundColor: colors.chatBackground,
        },
      ]}
    >
      {editingMessage ? (
        <View
          style={[
            styles.contextBar,
            {
              backgroundColor: colors.composerBg,
              borderLeftColor: colors.primary,
            },
            !isDark && styles.pillElevation,
          ]}
        >
          <View style={styles.contextInfo}>
            <Text
              style={[
                styles.contextTitle,
                {
                  color: colors.primary,
                },
              ]}
            >
              Edit message
            </Text>
            <Text
              style={[
                styles.contextBody,
                {
                  color: colors.textSecondary,
                },
              ]}
              numberOfLines={1}
            >
              {editingMessage.text}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              onCancelEdit();
              setText('');
            }}
            style={styles.contextClose}
          >
            <CloseIcon size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : replyTo ? (
        <View
          style={[
            styles.contextBar,
            {
              backgroundColor: colors.composerBg,
              borderLeftColor: colors.primary,
            },
            !isDark && styles.pillElevation,
          ]}
        >
          <View style={styles.contextInfo}>
            <Text
              style={[
                styles.contextTitle,
                {
                  color: colors.primary,
                },
              ]}
            >
              {replyTo.senderUsername}
            </Text>
            <Text
              style={[
                styles.contextBody,
                {
                  color: colors.textSecondary,
                },
              ]}
              numberOfLines={1}
            >
              {replyTo.text ||
                (replyTo.type === 'image'
                  ? 'Photo'
                  : replyTo.type === 'video'
                  ? 'Video'
                  : 'Attachment')}
            </Text>
          </View>
          <TouchableOpacity onPress={onCancelReply} style={styles.contextClose}>
            <CloseIcon size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : null}

      {emojiOpen ? (
        <View
          style={[
            styles.emojiTray,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          {[...QUICK_REACTIONS, ...EXTRA_EMOJIS].map(emoji => (
            <TouchableOpacity
              key={emoji}
              onPress={() => handleAppendEmoji(emoji)}
              style={styles.emojiTrayBtn}
            >
              <Text style={styles.emojiTrayText}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {validationError ? (
        <Text
          style={[
            styles.validationText,
            {
              color: colors.danger,
            },
          ]}
        >
          {validationError}
        </Text>
      ) : null}

      {/* Floating WhatsApp Composer Row OR Active Voice Recording Bar */}
      {isRecording ? (
        <View style={styles.composerRow}>
          <View
            style={[
              styles.recordingBar,
              {
                backgroundColor: colors.composerBg,
              },
              !isDark && styles.pillElevation,
            ]}
          >
            <TouchableOpacity
              onPress={handleCancelRecording}
              style={styles.recCancelBtn}
              accessibilityLabel="Cancel voice recording"
            >
              <TrashIcon size={20} color={colors.danger} />
            </TouchableOpacity>

            <View style={styles.recCenter}>
              <Animated.View
                style={[
                  styles.recDot,
                  {
                    opacity: recPulse,
                  },
                ]}
              />
              <Text
                style={[
                  styles.recTimer,
                  {
                    color: colors.text,
                  },
                ]}
              >
                {formatVoiceDuration(recordElapsedMs / 1000)}
              </Text>
              <Text
                style={[
                  styles.recLabel,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Recording...
              </Text>
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleSendRecording}
            disabled={uploadingMedia}
            style={[
              styles.sendFab,
              {
                backgroundColor: colors.primary,
              },
            ]}
            accessibilityLabel="Send voice message"
          >
            <SendIcon size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.composerRow}>
          <View
            style={[
              styles.pillInputBar,
              {
                backgroundColor: colors.composerBg,
              },
              !isDark && styles.pillElevation,
            ]}
          >
            <TouchableOpacity
              onPress={() => setEmojiOpen(prev => !prev)}
              style={styles.inlineIconBtn}
              accessibilityLabel="Emoji picker"
            >
              <SmileIcon
                size={22}
                color={emojiOpen ? colors.primary : colors.textSecondary}
              />
            </TouchableOpacity>

            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={handleChangeText}
              placeholder={editingMessage ? 'Edit message' : 'Message'}
              placeholderTextColor={colors.textSecondary}
              multiline
              maxLength={4000}
              style={[
                styles.input,
                {
                  color: colors.text,
                },
              ]}
            />

            {!editingMessage ? (
              <TouchableOpacity
                disabled={uploadingMedia}
                onPress={() => setPickerOpen(true)}
                style={styles.inlineIconBtn}
                accessibilityLabel="Attach media"
              >
                {uploadingMedia ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <AttachIcon size={20} color={colors.textSecondary} />
                )}
              </TouchableOpacity>
            ) : null}
          </View>

          {editingMessage || text.trim().length > 0 ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleSubmit}
              disabled={uploadingMedia}
              style={[
                styles.sendFab,
                {
                  backgroundColor: colors.primary,
                },
              ]}
              accessibilityLabel={editingMessage ? 'Save edit' : 'Send message'}
            >
              {editingMessage ? (
                <CheckIcon size={22} color="#FFFFFF" strokeWidth={2.6} />
              ) : (
                <SendIcon size={20} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleStartRecording}
              disabled={uploadingMedia}
              style={[
                styles.sendFab,
                {
                  backgroundColor: colors.primary,
                },
              ]}
              accessibilityLabel="Record voice message"
            >
              <MicIcon size={22} color="#FFFFFF" strokeWidth={2.1} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Media Picker Sheet */}
      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerOpen(false)}
      >
        <Pressable
          style={[
            styles.overlay,
            {
              backgroundColor: colors.overlay,
            },
          ]}
          onPress={() => setPickerOpen(false)}
        >
          <Pressable
            style={[
              styles.pickerSheet,
              {
                backgroundColor: colors.surface,
              },
            ]}
            onPress={() => {}}
          >
            <View
              style={[
                styles.handle,
                {
                  backgroundColor: colors.textMuted,
                },
              ]}
            />
            <Text
              style={[
                styles.pickerTitle,
                {
                  color: colors.text,
                },
              ]}
            >
              Share Media
            </Text>

            <View style={styles.pickerGrid}>
              <TouchableOpacity
                style={styles.pickerGridItem}
                onPress={() => pickMedia('library-photo')}
              >
                <View style={[styles.gridCircle, styles.circlePurple]}>
                  <Text style={styles.gridEmoji}>🖼</Text>
                </View>
                <Text
                  style={[
                    styles.gridLabel,
                    {
                      color: colors.text,
                    },
                  ]}
                >
                  Gallery
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.pickerGridItem}
                onPress={() => pickMedia('camera-photo')}
              >
                <View style={[styles.gridCircle, styles.circleRose]}>
                  <Text style={styles.gridEmoji}>📷</Text>
                </View>
                <Text
                  style={[
                    styles.gridLabel,
                    {
                      color: colors.text,
                    },
                  ]}
                >
                  Camera
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.pickerGridItem}
                onPress={() => pickMedia('library-video')}
              >
                <View style={[styles.gridCircle, styles.circleBlue]}>
                  <Text style={styles.gridEmoji}>🎬</Text>
                </View>
                <Text
                  style={[
                    styles.gridLabel,
                    {
                      color: colors.text,
                    },
                  ]}
                >
                  Video
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.pickerGridItem}
                onPress={() => pickMedia('camera-video')}
              >
                <View style={[styles.gridCircle, styles.circleEmerald]}>
                  <Text style={styles.gridEmoji}>🎥</Text>
                </View>
                <Text
                  style={[
                    styles.gridLabel,
                    {
                      color: colors.text,
                    },
                  ]}
                >
                  Record
                </Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  outer: {
    paddingHorizontal: 8,
    paddingTop: 4,
    paddingBottom: 8,
  },
  disabledContainer: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  disabledPill: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    width: '100%',
    alignItems: 'center',
  },
  disabledText: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
  contextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderLeftWidth: 3,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 6,
  },
  contextInfo: {
    flex: 1,
  },
  contextTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  contextBody: {
    fontSize: 12.5,
    marginTop: 1,
  },
  contextClose: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  contextCloseText: {
    fontSize: 22,
    fontWeight: '500',
    lineHeight: 22,
  },
  emojiTray: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    paddingVertical: 8,
    marginBottom: 6,
  },
  emojiTrayBtn: {
    width: '16.6%',
    alignItems: 'center',
    paddingVertical: 5,
  },
  emojiTrayText: {
    fontSize: 22,
  },
  validationText: {
    fontSize: 11.5,
    fontWeight: '600',
    marginBottom: 4,
    paddingHorizontal: 10,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  recordingBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 26,
    paddingHorizontal: 10,
    minHeight: 48,
    gap: 10,
  },
  recCancelBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  recDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#F15C6D',
  },
  recTimer: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  recLabel: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  pillInputBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 26,
    paddingHorizontal: 6,
    minHeight: 48,
  },
  pillElevation: {
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  inlineIconBtn: {
    width: 38,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiIcon: {
    fontSize: 21,
  },
  clipIcon: {
    fontSize: 18,
  },
  input: {
    flex: 1,
    fontSize: 16,
    lineHeight: 21,
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 4,
    maxHeight: 110,
    minHeight: 46,
  },
  sendFab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  sendIcon: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '700',
    marginLeft: 2,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 22,
    paddingBottom: 30,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginTop: 10,
    marginBottom: 14,
    opacity: 0.4,
  },
  pickerTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 18,
  },
  pickerGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  pickerGridItem: {
    alignItems: 'center',
    gap: 8,
    width: 68,
  },
  gridCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circlePurple: {
    backgroundColor: '#7F66FF',
  },
  circleRose: {
    backgroundColor: '#EC407A',
  },
  circleBlue: {
    backgroundColor: '#0288D1',
  },
  circleEmerald: {
    backgroundColor: '#00A884',
  },
  gridEmoji: {
    fontSize: 22,
  },
  gridLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
