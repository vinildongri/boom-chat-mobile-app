import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { QUICK_REACTIONS } from '../config';
import { useTheme } from '../context/ThemeContext';
import {
  formatDateSeparator,
  formatFileSize,
  formatMessageTime,
  getSenderNameColor,
  isSameCalendarDay,
  parseTextWithLinks,
  resolveMediaUrl,
} from '../utils/format';
import {
  CloseIcon,
  EditIcon,
  FileIcon,
  PauseIcon,
  PhoneIcon,
  PlayIcon,
  TrashIcon,
} from './Icons';
import { MessageTicks } from './MessageTicks';
import {
  formatVoiceDuration,
  stopVoicePlayback,
  subscribeVoicePlayback,
  toggleVoicePlayback,
} from '../utils/voiceAudio';
const WAVE_BARS = [
  6, 12, 18, 9, 15, 22, 11, 16, 20, 8, 14, 19, 12, 17, 10, 15, 11, 7,
];
const EXTRA_REACTIONS = ['😊', '🔥', '🎉', '😎', '💯', '🤝', '👏', '😍'];
function isMessageOwn(item, currentUserId, currentUsername) {
  if (currentUserId && item.senderId) {
    if (
      item.senderId.trim().toLowerCase() === currentUserId.trim().toLowerCase()
    ) {
      return true;
    }
  }
  if (!item.senderId && currentUsername && item.senderUsername) {
    return (
      item.senderUsername.trim().toLowerCase() ===
      currentUsername.trim().toLowerCase()
    );
  }
  return false;
}
function splitBySearchQuery(input, query) {
  const needle = query.trim().toLowerCase();
  if (!needle || !input) {
    return [
      {
        text: input,
        matched: false,
      },
    ];
  }
  const lower = input.toLowerCase();
  const parts = [];
  let cursor = 0;
  let idx = lower.indexOf(needle, cursor);
  while (idx !== -1) {
    if (idx > cursor) {
      parts.push({
        text: input.slice(cursor, idx),
        matched: false,
      });
    }
    parts.push({
      text: input.slice(idx, idx + needle.length),
      matched: true,
    });
    cursor = idx + needle.length;
    idx = lower.indexOf(needle, cursor);
  }
  if (cursor < input.length) {
    parts.push({
      text: input.slice(cursor),
      matched: false,
    });
  }
  return parts;
}
export function ChatRoom({
  messages,
  loading,
  currentUserId,
  currentUsername = '',
  isDirect,
  canDeleteOthers,
  searchQuery = '',
  activeMatchMessageId = null,
  scrollToMatchKey = 0,
  onReact,
  onReply,
  onEdit,
  onDeleteForMe,
  onDeleteForEveryone,
}) {
  const { colors, isDark } = useTheme();
  const listRef = useRef(null);
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [showMoreEmojis, setShowMoreEmojis] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState(null);
  const [voiceState, setVoiceState] = useState({
    messageId: null,
    isPlaying: false,
    positionMs: 0,
    durationMs: 0,
  });
  const prevCountRef = useRef(0);
  useEffect(() => {
    const unsub = subscribeVoicePlayback(setVoiceState);
    return () => {
      unsub();
      stopVoicePlayback().catch(() => {});
    };
  }, []);
  const closeActionSheet = useCallback(() => {
    setSelectedMessage(null);
    setShowMoreEmojis(false);
  }, []);

  // Scroll to bottom on new messages (only when not actively searching)
  useEffect(() => {
    if (searchQuery.trim().length > 0) {
      prevCountRef.current = messages.length;
      return undefined;
    }
    if (messages.length > prevCountRef.current) {
      const timer = setTimeout(() => {
        listRef.current?.scrollToEnd({
          animated: prevCountRef.current > 0,
        });
      }, 60);
      prevCountRef.current = messages.length;
      return () => clearTimeout(timer);
    }
    prevCountRef.current = messages.length;
    return undefined;
  }, [messages.length, searchQuery]);

  // Scroll to active search match
  useEffect(() => {
    if (!activeMatchMessageId) {
      return;
    }
    const index = messages.findIndex(m => m.id === activeMatchMessageId);
    if (index < 0) {
      return;
    }
    try {
      listRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.45,
      });
    } catch {
      // Handled by onScrollToIndexFailed fallback.
    }
  }, [activeMatchMessageId, messages, scrollToMatchKey]);
  const handleOpenUrl = useCallback(async url => {
    if (!url) {
      return;
    }
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert(
          'Cannot open link',
          'This URL cannot be opened on your device.',
        );
      }
    } catch {
      Alert.alert('Cannot open link', 'Unable to open this link safely.');
    }
  }, []);
  const renderHighlightedChunk = useCallback(
    (rawText, isActiveMatch, baseKey) => {
      if (!searchQuery.trim()) {
        return rawText;
      }
      const chunks = splitBySearchQuery(rawText, searchQuery);
      return chunks.map((chunk, cIdx) =>
        chunk.matched ? (
          <Text
            key={`${baseKey}-h-${cIdx}`}
            style={[
              styles.searchHighlight,
              isActiveMatch && styles.searchHighlightActive,
            ]}
          >
            {chunk.text}
          </Text>
        ) : (
          <Text key={`${baseKey}-t-${cIdx}`}>{chunk.text}</Text>
        ),
      );
    },
    [searchQuery],
  );
  const renderLinkifiedText = useCallback(
    (text, isOwn, isActiveMatch) => {
      const segments = parseTextWithLinks(text);
      const baseColor = isOwn ? colors.bubbleOwnText : colors.bubbleOtherText;
      const linkColor = isDark ? '#53BDEB' : '#027EB5';
      return (
        <Text
          style={[
            styles.messageText,
            {
              color: baseColor,
            },
          ]}
        >
          {segments.map((seg, idx) =>
            seg.url ? (
              <Text
                key={`${idx}-${seg.url}`}
                style={[
                  styles.linkText,
                  {
                    color: linkColor,
                  },
                ]}
                onPress={() => handleOpenUrl(seg.url)}
              >
                {renderHighlightedChunk(seg.text, isActiveMatch, `l-${idx}`)}
              </Text>
            ) : (
              <Text key={idx}>
                {renderHighlightedChunk(seg.text, isActiveMatch, `p-${idx}`)}
              </Text>
            ),
          )}
        </Text>
      );
    },
    [
      colors.bubbleOtherText,
      colors.bubbleOwnText,
      handleOpenUrl,
      isDark,
      renderHighlightedChunk,
    ],
  );
  const renderMediaBlock = useCallback(
    (msg, isOwn, isActiveMatch) => {
      if (!msg.media?.url) {
        return null;
      }
      const mediaUrl = resolveMediaUrl(msg.media.url);
      if (!mediaUrl) {
        return null;
      }
      if (msg.type === 'image') {
        const hasCaption = Boolean(msg.text && msg.text.trim().length > 0);
        return (
          <TouchableOpacity
            activeOpacity={0.92}
            onPress={() => setPreviewImageUrl(mediaUrl)}
            onLongPress={() => setSelectedMessage(msg)}
            style={styles.imageWrapper}
          >
            <Image
              source={{
                uri: mediaUrl,
              }}
              style={styles.mediaImage}
              resizeMode="cover"
            />
            {!hasCaption ? (
              <View style={styles.imageMetaOverlay}>
                {msg.isEdited ? (
                  <Text style={styles.imageOverlayEdited}>edited</Text>
                ) : null}
                <Text style={styles.imageOverlayTime}>
                  {formatMessageTime(msg.createdAt)}
                </Text>
                {isOwn && !msg.isDeletedForEveryone ? (
                  <MessageTicks status={msg.status} size={14} overlay />
                ) : null}
              </View>
            ) : null}
          </TouchableOpacity>
        );
      }
      if (msg.type === 'audio') {
        const isCurrent = voiceState.messageId === msg.id;
        const isPlayingThis = isCurrent && voiceState.isPlaying;
        const totalSec =
          isCurrent && voiceState.durationMs > 0
            ? voiceState.durationMs / 1000
            : msg.media.duration ?? 0;
        const elapsedSec = isCurrent ? voiceState.positionMs / 1000 : 0;
        const progress =
          isCurrent && totalSec > 0
            ? Math.min(1, Math.max(0, elapsedSec / totalSec))
            : 0;
        const activeBars = Math.round(progress * WAVE_BARS.length);
        const displayDur = formatVoiceDuration(
          isCurrent && elapsedSec > 0 ? elapsedSec : totalSec,
        );
        return (
          <View style={styles.voiceNoteWrap}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() =>
                toggleVoicePlayback(msg.id, mediaUrl, msg.media?.duration ?? 0)
              }
              style={[
                styles.voicePlayBtn,
                {
                  backgroundColor: colors.primary,
                },
              ]}
              accessibilityLabel={
                isPlayingThis ? 'Pause voice message' : 'Play voice message'
              }
            >
              {isPlayingThis ? (
                <PauseIcon size={16} color="#FFFFFF" />
              ) : (
                <PlayIcon size={16} color="#FFFFFF" />
              )}
            </TouchableOpacity>

            <View style={styles.voiceWaveCol}>
              <View style={styles.waveRow}>
                {WAVE_BARS.map((height, bIdx) => (
                  <View
                    key={bIdx}
                    style={[
                      styles.waveBar,
                      {
                        height,
                        backgroundColor:
                          bIdx < activeBars
                            ? colors.primary
                            : isOwn
                            ? 'rgba(233, 237, 239, 0.35)'
                            : colors.textMuted,
                      },
                    ]}
                  />
                ))}
              </View>
              <Text
                style={[
                  styles.voiceDurationText,
                  {
                    color: isOwn
                      ? colors.bubbleOwnMeta
                      : colors.bubbleOtherMeta,
                  },
                ]}
              >
                {displayDur}
              </Text>
            </View>
          </View>
        );
      }
      const fileLabel =
        msg.media.originalName ||
        msg.media.fileName ||
        (msg.type === 'video' ? 'Video attachment' : 'Document');
      const subLabel =
        formatFileSize(msg.media.size) ||
        (msg.type === 'video' ? 'Tap to play video' : 'Tap to open file');
      return (
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => handleOpenUrl(mediaUrl)}
          onLongPress={() => setSelectedMessage(msg)}
          style={[
            styles.mediaCard,
            {
              backgroundColor: isOwn
                ? colors.bubbleOwnQuoteBg
                : colors.bubbleOtherQuoteBg,
            },
          ]}
        >
          <View
            style={[
              styles.mediaIconBox,
              {
                backgroundColor: colors.primarySoft,
              },
            ]}
          >
            {msg.type === 'file' ? (
              <FileIcon size={19} color={colors.primary} />
            ) : (
              <Text
                style={[
                  styles.mediaIcon,
                  {
                    color: colors.primary,
                  },
                ]}
              >
                {msg.type === 'video' ? '▶' : '♪'}
              </Text>
            )}
          </View>
          <View style={styles.mediaMeta}>
            <Text
              style={[
                styles.mediaTitle,
                {
                  color: isOwn ? colors.bubbleOwnText : colors.bubbleOtherText,
                },
              ]}
              numberOfLines={1}
            >
              {renderHighlightedChunk(
                fileLabel,
                isActiveMatch,
                `file-${msg.id}`,
              )}
            </Text>
            <Text
              style={[
                styles.mediaSubtitle,
                {
                  color: isOwn ? colors.bubbleOwnMeta : colors.bubbleOtherMeta,
                },
              ]}
            >
              {subLabel}
            </Text>
          </View>
        </TouchableOpacity>
      );
    },
    [
      colors.bubbleOtherMeta,
      colors.bubbleOtherQuoteBg,
      colors.bubbleOtherText,
      colors.bubbleOwnMeta,
      colors.bubbleOwnQuoteBg,
      colors.bubbleOwnText,
      colors.primary,
      colors.primarySoft,
      colors.textMuted,
      handleOpenUrl,
      renderHighlightedChunk,
      voiceState,
    ],
  );
  const renderItem = useCallback(
    ({ item, index }) => {
      const prevMsg = index > 0 ? messages[index - 1] : null;
      const showDatePill =
        !prevMsg || !isSameCalendarDay(prevMsg.createdAt, item.createdAt);
      const dateLabel = showDatePill ? formatDateSeparator(item.createdAt) : '';
      const datePillNode = dateLabel ? (
        <View style={styles.datePillWrapper}>
          <View
            style={[
              styles.datePill,
              {
                backgroundColor: colors.pillBg,
              },
              !isDark && styles.pillShadow,
            ]}
          >
            <Text
              style={[
                styles.datePillText,
                {
                  color: colors.pillText,
                },
              ]}
            >
              {dateLabel}
            </Text>
          </View>
        </View>
      ) : null;
      if (item.type === 'system' || item.type === 'call') {
        return (
          <View>
            {datePillNode}
            <View style={styles.pillWrapper}>
              <View
                style={[
                  styles.systemPill,
                  {
                    backgroundColor: colors.pillBg,
                  },
                  !isDark && styles.pillShadow,
                ]}
              >
                {item.type === 'call' ? (
                  <PhoneIcon size={13} color={colors.pillText} />
                ) : null}
                <Text
                  style={[
                    styles.systemPillText,
                    {
                      color: colors.pillText,
                    },
                  ]}
                >
                  {item.text || (item.type === 'call' ? 'Call event' : '')}
                </Text>
              </View>
            </View>
          </View>
        );
      }
      const isOwn = isMessageOwn(item, currentUserId, currentUsername);
      const isDeleted = Boolean(item.isDeletedForEveryone);
      const showTicks = isOwn && !isDeleted;
      const isSameSenderAsPrev = Boolean(
        prevMsg &&
          !showDatePill &&
          prevMsg.type !== 'system' &&
          prevMsg.type !== 'call' &&
          (prevMsg.senderId && item.senderId
            ? prevMsg.senderId === item.senderId
            : prevMsg.senderUsername === item.senderUsername),
      );
      const hasReactions =
        !isDeleted && item.reactions && item.reactions.length > 0;
      const showSenderName = !isOwn && !isDirect && !isSameSenderAsPrev;
      const senderColor = getSenderNameColor(
        item.senderId || item.senderUsername,
        isDark,
      );
      const isImageOnly =
        !isDeleted &&
        item.type === 'image' &&
        Boolean(item.media?.url) &&
        !(item.text && item.text.trim().length > 0);
      const replyAccentColor = isOwn
        ? colors.primary
        : getSenderNameColor(
            item.replyTo?.senderId || item.replyTo?.senderUsername,
            isDark,
          );
      const isActiveMatch = Boolean(
        activeMatchMessageId && activeMatchMessageId === item.id,
      );
      return (
        <View style={styles.itemOuter}>
          {datePillNode}
          <View
            style={[
              styles.messageRow,
              isOwn ? styles.messageRowOwn : styles.messageRowOther,
              isSameSenderAsPrev ? styles.groupedRow : styles.separateRow,
              hasReactions && styles.messageRowWithReaction,
            ]}
          >
            <TouchableOpacity
              activeOpacity={0.86}
              delayLongPress={240}
              disabled={isDeleted}
              onLongPress={() => setSelectedMessage(item)}
              style={[
                styles.bubble,
                isImageOnly && styles.imageOnlyBubble,
                isOwn
                  ? [
                      styles.bubbleOwn,
                      {
                        backgroundColor: colors.bubbleOwn,
                      },
                      !isSameSenderAsPrev && styles.bubbleOwnTail,
                    ]
                  : [
                      styles.bubbleOther,
                      {
                        backgroundColor: colors.bubbleOther,
                      },
                      !isSameSenderAsPrev && styles.bubbleOtherTail,
                    ],
                isActiveMatch && styles.activeMatchBubble,
                !isDark && styles.bubbleShadow,
              ]}
            >
              {showSenderName ? (
                <Text
                  style={[
                    styles.senderName,
                    {
                      color: senderColor,
                    },
                    isImageOnly && styles.imageSenderPadding,
                  ]}
                  numberOfLines={1}
                >
                  {renderHighlightedChunk(
                    item.senderUsername,
                    isActiveMatch,
                    `sender-${item.id}`,
                  )}
                </Text>
              ) : null}

              {!isDeleted && item.replyTo ? (
                <View
                  style={[
                    styles.replyBox,
                    {
                      backgroundColor: isOwn
                        ? colors.bubbleOwnQuoteBg
                        : colors.bubbleOtherQuoteBg,
                      borderLeftColor: replyAccentColor,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.replyAuthor,
                      {
                        color: replyAccentColor,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {item.replyTo.senderId === currentUserId
                      ? 'You'
                      : item.replyTo.senderUsername}
                  </Text>
                  <Text
                    style={[
                      styles.replyText,
                      {
                        color: isOwn
                          ? colors.bubbleOwnMeta
                          : colors.bubbleOtherMeta,
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {item.replyTo.text ||
                      (item.replyTo.type === 'image'
                        ? 'Photo'
                        : item.replyTo.type === 'video'
                        ? 'Video'
                        : 'Attachment')}
                  </Text>
                </View>
              ) : null}

              {!isDeleted ? renderMediaBlock(item, isOwn, isActiveMatch) : null}

              {isDeleted ? (
                <View style={styles.textMetaWrap}>
                  <Text
                    style={[
                      styles.deletedText,
                      {
                        color: isOwn
                          ? colors.bubbleOwnMeta
                          : colors.bubbleOtherMeta,
                      },
                    ]}
                  >
                    ⊘ This message was deleted
                  </Text>
                  <View style={styles.metaRow}>
                    <Text
                      style={[
                        styles.timeText,
                        {
                          color: isOwn
                            ? colors.bubbleOwnMeta
                            : colors.bubbleOtherMeta,
                        },
                      ]}
                    >
                      {formatMessageTime(item.createdAt)}
                    </Text>
                  </View>
                </View>
              ) : item.text ? (
                <View style={styles.textMetaWrap}>
                  {renderLinkifiedText(item.text, isOwn, isActiveMatch)}
                  <View style={styles.metaRow}>
                    {item.isEdited ? (
                      <Text
                        style={[
                          styles.editedLabel,
                          {
                            color: isOwn
                              ? colors.bubbleOwnMeta
                              : colors.bubbleOtherMeta,
                          },
                        ]}
                      >
                        edited
                      </Text>
                    ) : null}
                    <Text
                      style={[
                        styles.timeText,
                        {
                          color: isOwn
                            ? colors.bubbleOwnMeta
                            : colors.bubbleOtherMeta,
                        },
                      ]}
                    >
                      {formatMessageTime(item.createdAt)}
                    </Text>
                    {showTicks ? (
                      <MessageTicks status={item.status} size={15} />
                    ) : null}
                  </View>
                </View>
              ) : !isImageOnly ? (
                <View style={styles.metaRow}>
                  {item.isEdited ? (
                    <Text
                      style={[
                        styles.editedLabel,
                        {
                          color: isOwn
                            ? colors.bubbleOwnMeta
                            : colors.bubbleOtherMeta,
                        },
                      ]}
                    >
                      edited
                    </Text>
                  ) : null}
                  <Text
                    style={[
                      styles.timeText,
                      {
                        color: isOwn
                          ? colors.bubbleOwnMeta
                          : colors.bubbleOtherMeta,
                      },
                    ]}
                  >
                    {formatMessageTime(item.createdAt)}
                  </Text>
                  {showTicks ? (
                    <MessageTicks status={item.status} size={15} />
                  ) : null}
                </View>
              ) : null}
            </TouchableOpacity>

            {hasReactions ? (
              <View
                style={[
                  styles.reactionsRow,
                  isOwn ? styles.reactionsOwn : styles.reactionsOther,
                ]}
              >
                {item.reactions.map(reaction => {
                  const reactedByMe = Boolean(
                    currentUserId && reaction.userIds.includes(currentUserId),
                  );
                  return (
                    <TouchableOpacity
                      key={reaction.emoji}
                      onPress={() => onReact(item, reaction.emoji)}
                      style={[
                        styles.reactionChip,
                        {
                          backgroundColor: reactedByMe
                            ? colors.primarySoft
                            : colors.surface,
                          borderColor: reactedByMe
                            ? colors.primary
                            : colors.border,
                        },
                      ]}
                    >
                      <Text style={styles.reactionEmoji}>{reaction.emoji}</Text>
                      {reaction.count > 1 ? (
                        <Text
                          style={[
                            styles.reactionCount,
                            {
                              color: reactedByMe
                                ? colors.primary
                                : colors.textSecondary,
                            },
                          ]}
                        >
                          {reaction.count}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>
      );
    },
    [
      activeMatchMessageId,
      colors.border,
      colors.bubbleOther,
      colors.bubbleOtherMeta,
      colors.bubbleOtherQuoteBg,
      colors.bubbleOwn,
      colors.bubbleOwnMeta,
      colors.bubbleOwnQuoteBg,
      colors.pillBg,
      colors.pillText,
      colors.primary,
      colors.primarySoft,
      colors.surface,
      colors.textSecondary,
      currentUserId,
      currentUsername,
      isDark,
      isDirect,
      messages,
      onReact,
      renderHighlightedChunk,
      renderLinkifiedText,
      renderMediaBlock,
    ],
  );
  const selectedIsOwn = Boolean(
    selectedMessage &&
      isMessageOwn(selectedMessage, currentUserId, currentUsername),
  );
  const canEditSelected = Boolean(
    selectedMessage &&
      !selectedMessage.isDeletedForEveryone &&
      selectedIsOwn &&
      (selectedMessage.type === 'user' || Boolean(selectedMessage.text)),
  );
  const canDeleteEveryoneSelected = Boolean(
    selectedMessage &&
      !selectedMessage.isDeletedForEveryone &&
      (selectedIsOwn || canDeleteOthers),
  );
  if (loading && messages.length === 0) {
    return (
      <View
        style={[
          styles.centered,
          {
            backgroundColor: colors.chatBackground,
          },
        ]}
      >
        <ActivityIndicator size="large" color={colors.primary} />
        <Text
          style={[
            styles.loadingText,
            {
              color: colors.textSecondary,
            },
          ]}
        >
          Loading messages...
        </Text>
      </View>
    );
  }
  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.chatBackground,
        },
      ]}
    >
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        onScrollToIndexFailed={info => {
          setTimeout(() => {
            listRef.current?.scrollToOffset({
              offset: Math.max(0, info.averageItemLength * info.index - 120),
              animated: true,
            });
          }, 80);
        }}
        contentContainerStyle={
          messages.length === 0 ? styles.emptyList : styles.listContent
        }
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <View
            style={[
              styles.emptyPill,
              {
                backgroundColor: colors.pillBg,
              },
              !isDark && styles.pillShadow,
            ]}
          >
            <Text
              style={[
                styles.emptyTitle,
                {
                  color: colors.pillText,
                },
              ]}
            >
              No messages yet. Say hello to start chatting!
            </Text>
          </View>
        }
      />

      {/* Long-press Action Sheet */}
      <Modal
        visible={Boolean(selectedMessage)}
        transparent
        animationType="fade"
        onRequestClose={closeActionSheet}
      >
        <Pressable
          style={[
            styles.overlay,
            {
              backgroundColor: colors.overlay,
            },
          ]}
          onPress={closeActionSheet}
        >
          <Pressable
            style={[
              styles.actionSheet,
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

            {selectedMessage ? (
              <>
                <View style={styles.sheetPreview}>
                  <Text
                    style={[
                      styles.sheetPreviewAuthor,
                      {
                        color: colors.primary,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {selectedIsOwn ? 'You' : selectedMessage.senderUsername}
                  </Text>
                  <Text
                    style={[
                      styles.sheetPreviewBody,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {selectedMessage.text ||
                      (selectedMessage.type === 'image'
                        ? 'Photo'
                        : selectedMessage.type === 'video'
                        ? 'Video'
                        : 'Attachment')}
                  </Text>
                </View>

                <View
                  style={[
                    styles.emojiBar,
                    {
                      backgroundColor: colors.surfaceMuted,
                    },
                  ]}
                >
                  {QUICK_REACTIONS.map(emoji => {
                    const alreadyReacted = Boolean(
                      currentUserId &&
                        selectedMessage.reactions.some(
                          r =>
                            r.emoji === emoji &&
                            r.userIds.includes(currentUserId),
                        ),
                    );
                    return (
                      <TouchableOpacity
                        key={emoji}
                        style={[
                          styles.emojiBtn,
                          alreadyReacted && {
                            backgroundColor: colors.primarySoft,
                          },
                        ]}
                        onPress={() => {
                          const target = selectedMessage;
                          closeActionSheet();
                          onReact(target, emoji);
                        }}
                      >
                        <Text style={styles.emojiText}>{emoji}</Text>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={[
                      styles.emojiMoreBtn,
                      {
                        backgroundColor: colors.surface,
                      },
                    ]}
                    onPress={() => setShowMoreEmojis(prev => !prev)}
                  >
                    <Text
                      style={[
                        styles.emojiMoreText,
                        {
                          color: colors.textSecondary,
                        },
                      ]}
                    >
                      {showMoreEmojis ? '−' : '+'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {showMoreEmojis ? (
                  <View
                    style={[
                      styles.emojiExtraBar,
                      {
                        backgroundColor: colors.surfaceMuted,
                      },
                    ]}
                  >
                    {EXTRA_REACTIONS.map(emoji => (
                      <TouchableOpacity
                        key={emoji}
                        style={styles.emojiExtraBtn}
                        onPress={() => {
                          const target = selectedMessage;
                          closeActionSheet();
                          onReact(target, emoji);
                        }}
                      >
                        <Text style={styles.emojiText}>{emoji}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.actionRow,
                    {
                      borderBottomColor: colors.divider,
                    },
                  ]}
                  onPress={() => {
                    const target = selectedMessage;
                    closeActionSheet();
                    onReply(target);
                  }}
                >
                  <Text
                    style={[
                      styles.actionIconGlyph,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                  >
                    ↩
                  </Text>
                  <Text
                    style={[
                      styles.actionText,
                      {
                        color: colors.text,
                      },
                    ]}
                  >
                    Reply
                  </Text>
                </TouchableOpacity>

                {canEditSelected ? (
                  <TouchableOpacity
                    style={[
                      styles.actionRow,
                      {
                        borderBottomColor: colors.divider,
                      },
                    ]}
                    onPress={() => {
                      const target = selectedMessage;
                      closeActionSheet();
                      onEdit(target);
                    }}
                  >
                    <EditIcon size={18} color={colors.primary} />
                    <Text
                      style={[
                        styles.actionText,
                        {
                          color: colors.text,
                        },
                      ]}
                    >
                      Edit message
                    </Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.actionRow,
                    {
                      borderBottomColor: colors.divider,
                    },
                  ]}
                  onPress={() => {
                    const target = selectedMessage;
                    closeActionSheet();
                    onDeleteForMe(target);
                  }}
                >
                  <TrashIcon size={18} color={colors.textSecondary} />
                  <Text
                    style={[
                      styles.actionText,
                      {
                        color: colors.text,
                      },
                    ]}
                  >
                    Delete for me
                  </Text>
                </TouchableOpacity>

                {canDeleteEveryoneSelected ? (
                  <TouchableOpacity
                    style={[styles.actionRow, styles.actionRowLast]}
                    onPress={() => {
                      const target = selectedMessage;
                      closeActionSheet();
                      Alert.alert(
                        'Delete for everyone?',
                        'This will remove the message for all participants.',
                        [
                          {
                            text: 'Cancel',
                            style: 'cancel',
                          },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: () => onDeleteForEveryone(target),
                          },
                        ],
                      );
                    }}
                  >
                    <TrashIcon size={18} color={colors.danger} />
                    <Text
                      style={[
                        styles.actionText,
                        {
                          color: colors.danger,
                        },
                      ]}
                    >
                      Delete for everyone
                    </Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.cancelBtn,
                    {
                      backgroundColor: colors.surfaceMuted,
                    },
                  ]}
                  onPress={closeActionSheet}
                >
                  <Text
                    style={[
                      styles.cancelText,
                      {
                        color: colors.text,
                      },
                    ]}
                  >
                    Cancel
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Fullscreen Image Preview */}
      <Modal
        visible={Boolean(previewImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUrl(null)}
      >
        <Pressable
          style={styles.previewOverlay}
          onPress={() => setPreviewImageUrl(null)}
        >
          <TouchableOpacity
            style={styles.previewClose}
            onPress={() => setPreviewImageUrl(null)}
          >
            <CloseIcon size={22} color="#FFFFFF" />
          </TouchableOpacity>
          {previewImageUrl ? (
            <Image
              source={{
                uri: previewImageUrl,
              }}
              style={styles.previewImage}
              resizeMode="contain"
            />
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 14,
  },
  listContent: {
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 10,
  },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyPill: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    maxWidth: '85%',
  },
  emptyTitle: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
  datePillWrapper: {
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  datePill: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  datePillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pillWrapper: {
    alignItems: 'center',
    marginVertical: 6,
  },
  systemPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    maxWidth: '86%',
  },
  systemPillText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  pillShadow: {
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.08,
    shadowRadius: 1,
  },
  itemOuter: {
    width: '100%',
  },
  messageRow: {
    maxWidth: '78%',
    position: 'relative',
  },
  separateRow: {
    marginTop: 7,
  },
  groupedRow: {
    marginTop: 2,
  },
  messageRowWithReaction: {
    marginBottom: 14,
  },
  messageRowOwn: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  messageRowOther: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  bubble: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 5,
    minWidth: 72,
  },
  activeMatchBubble: {
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    elevation: 3,
    shadowColor: '#F59E0B',
    shadowOffset: {
      width: 0,
      height: 0,
    },
    shadowOpacity: 0.45,
    shadowRadius: 6,
  },
  imageOnlyBubble: {
    padding: 3,
  },
  bubbleOwn: {
    borderRadius: 12,
  },
  bubbleOwnTail: {
    borderTopRightRadius: 2,
  },
  bubbleOther: {
    borderRadius: 12,
  },
  bubbleOtherTail: {
    borderTopLeftRadius: 2,
  },
  bubbleShadow: {
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.08,
    shadowRadius: 1,
  },
  senderName: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  imageSenderPadding: {
    paddingHorizontal: 6,
    paddingTop: 3,
  },
  replyBox: {
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 5,
  },
  replyAuthor: {
    fontSize: 12,
    fontWeight: '700',
  },
  replyText: {
    fontSize: 12,
    marginTop: 1,
  },
  imageWrapper: {
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  mediaImage: {
    width: 230,
    height: 196,
    borderRadius: 10,
  },
  imageMetaOverlay: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(11, 20, 26, 0.55)',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    gap: 3,
  },
  imageOverlayEdited: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 10,
    fontStyle: 'italic',
  },
  imageOverlayTime: {
    color: '#FFFFFF',
    fontSize: 11,
  },
  mediaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    padding: 9,
    marginBottom: 4,
    gap: 10,
    minWidth: 205,
  },
  mediaIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaIcon: {
    fontSize: 17,
    fontWeight: '700',
  },
  mediaMeta: {
    flex: 1,
  },
  mediaTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  mediaSubtitle: {
    fontSize: 11.5,
    marginTop: 1,
  },
  voiceNoteWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 210,
    paddingVertical: 4,
    paddingRight: 4,
  },
  voicePlayBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceWaveCol: {
    flex: 1,
    gap: 4,
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 24,
  },
  waveBar: {
    width: 3,
    borderRadius: 1.5,
  },
  voiceDurationText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  textMetaWrap: {
    gap: 1,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
  },
  deletedText: {
    fontSize: 14,
    fontStyle: 'italic',
  },
  searchHighlight: {
    backgroundColor: 'rgba(245, 158, 11, 0.38)',
    color: '#111B21',
    borderRadius: 3,
  },
  searchHighlightActive: {
    backgroundColor: '#F59E0B',
    color: '#0B141A',
    fontWeight: '700',
  },
  linkText: {
    textDecorationLine: 'underline',
    fontWeight: '500',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 2,
    gap: 3,
  },
  editedLabel: {
    fontSize: 10.5,
    fontStyle: 'italic',
  },
  timeText: {
    fontSize: 11,
    fontWeight: '400',
  },
  reactionsRow: {
    position: 'absolute',
    bottom: -14,
    flexDirection: 'row',
    gap: 4,
    zIndex: 4,
  },
  reactionsOwn: {
    right: 6,
  },
  reactionsOther: {
    left: 6,
  },
  reactionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1,
    gap: 3,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.1,
    shadowRadius: 1,
  },
  reactionEmoji: {
    fontSize: 13,
  },
  reactionCount: {
    fontSize: 11,
    fontWeight: '700',
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  actionSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 18,
    paddingBottom: 24,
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
  sheetPreview: {
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  sheetPreviewAuthor: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  sheetPreviewBody: {
    fontSize: 13.5,
    marginTop: 2,
  },
  emojiBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    borderRadius: 26,
    paddingVertical: 6,
    paddingHorizontal: 6,
    marginBottom: 10,
  },
  emojiBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiMoreBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiMoreText: {
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
  emojiExtraBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 6,
    marginBottom: 10,
  },
  emojiExtraBtn: {
    width: '25%',
    alignItems: 'center',
    paddingVertical: 6,
  },
  emojiText: {
    fontSize: 24,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionIconGlyph: {
    fontSize: 18,
    width: 19,
    textAlign: 'center',
  },
  actionRowLast: {
    borderBottomWidth: 0,
  },
  actionText: {
    fontSize: 15,
    fontWeight: '600',
  },
  cancelBtn: {
    marginTop: 10,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '700',
  },
  previewOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewClose: {
    position: 'absolute',
    top: 44,
    right: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    width: '94%',
    height: '80%',
  },
});
