import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiClient } from '../api/apiClient';
import { Avatar } from '../components/Avatar';
import {
  ArrowBackIcon,
  BanIcon,
  BellIcon,
  EditIcon,
  KeyIcon,
  LockIcon,
  LogOutIcon,
  MoonIcon,
  SunIcon,
  UserIcon,
} from '../components/Icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { normalizeUser, unwrapList } from '../utils/normalize';
import {
  hydrateSoundPreference,
  isSoundEnabled,
  playTestSound,
  setSoundEnabled,
  subscribeSoundPreference,
} from '../utils/sounds';
import { showMessageNotification } from '../utils/notifications';
import { promptDisableBatteryOptimization } from '../utils/pushService';
export function SettingsScreen({ navigation }) {
  const { user, updateProfile, updatePrivacy, updatePassword, logout } =
    useAuth();
  const { colors, isDark, toggleTheme } = useTheme();
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [loadingBlocked, setLoadingBlocked] = useState(true);
  const [unblockingId, setUnblockingId] = useState(null);
  const [expandedSection, setExpandedSection] = useState(null);
  const [soundsOn, setSoundsOn] = useState(isSoundEnabled());
  useEffect(() => {
    hydrateSoundPreference().then(val => setSoundsOn(val));
    return subscribeSoundPreference(val => setSoundsOn(val));
  }, []);
  useEffect(() => {
    setUsername(user?.username || '');
    setBio(user?.bio || '');
  }, [user?.bio, user?.username]);
  const loadBlocked = useCallback(async () => {
    try {
      const data = await apiClient.get('/users/blocked');
      const list = unwrapList(data, ['blockedUsers', 'users', 'data'])
        .map(normalizeUser)
        .filter(u => Boolean(u.id));
      setBlockedUsers(list);
    } catch {
      setBlockedUsers([]);
    } finally {
      setLoadingBlocked(false);
    }
  }, []);
  useEffect(() => {
    loadBlocked();
  }, [loadBlocked]);
  const toggleSection = key => {
    setExpandedSection(prev => (prev === key ? null : key));
  };
  const handleSaveProfile = async () => {
    if (!username.trim()) {
      Alert.alert('Username required', 'Username cannot be empty.');
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfile({
        username: username.trim(),
        bio: bio.trim(),
      });
      Alert.alert('Saved', 'Your profile has been updated.');
      setExpandedSection(null);
    } catch (err) {
      Alert.alert('Update failed', err?.message || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };
  const handleTogglePrivacy = async next => {
    try {
      await updatePrivacy(next);
    } catch (err) {
      Alert.alert(
        'Update failed',
        err?.message || 'Could not update privacy setting.',
      );
    }
  };
  const handleUpdatePassword = async () => {
    if (!currentPassword || !newPassword) {
      Alert.alert('Missing fields', 'Enter both current and new passwords.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert(
        'Password too short',
        'New password must be at least 6 characters.',
      );
      return;
    }
    setSavingPassword(true);
    try {
      await updatePassword({
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setExpandedSection(null);
      Alert.alert(
        'Password updated',
        'Your password and session were updated.',
      );
    } catch (err) {
      Alert.alert(
        'Update failed',
        err?.message || 'Could not update password.',
      );
    } finally {
      setSavingPassword(false);
    }
  };
  const handleUnblock = async target => {
    setUnblockingId(target.id);
    try {
      await apiClient.delete(`/users/${target.id}/block`);
      setBlockedUsers(prev => prev.filter(u => u.id !== target.id));
    } catch (err) {
      Alert.alert(
        'Unblock failed',
        err?.message || 'Could not unblock this user.',
      );
    } finally {
      setUnblockingId(null);
    }
  };
  const handleLogout = () => {
    Alert.alert(
      'Log out?',
      'You will need to sign in again to view your chats.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: () => {
            logout();
          },
        },
      ],
    );
  };
  return (
    <SafeAreaView
      style={[
        styles.safe,
        {
          backgroundColor: colors.background,
        },
      ]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
        >
          <ArrowBackIcon size={22} color={colors.text} />
        </TouchableOpacity>
        <Text
          style={[
            styles.topBarTitle,
            {
              color: colors.text,
            },
          ]}
        >
          Settings
        </Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* WhatsApp Profile Row */}
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => toggleSection('account')}
          style={[
            styles.profileCard,
            {
              backgroundColor: colors.surface,
              borderBottomColor: colors.border,
            },
          ]}
        >
          <Avatar
            name={user?.username}
            colorSeed={user?.id}
            size={62}
            showOnline
            isOnline
            borderColor={colors.surface}
          />
          <View style={styles.profileMeta}>
            <Text
              style={[
                styles.profileName,
                {
                  color: colors.text,
                },
              ]}
            >
              {user?.username}
            </Text>
            <Text
              style={[
                styles.profileBio,
                {
                  color: colors.textSecondary,
                },
              ]}
              numberOfLines={1}
            >
              {user?.bio || 'Hey there! I am using BoomChat.'}
            </Text>
            {user?.email ? (
              <Text
                style={[
                  styles.profileEmail,
                  {
                    color: colors.textMuted,
                  },
                ]}
                numberOfLines={1}
              >
                {user.email}
              </Text>
            ) : null}
          </View>
          <EditIcon size={19} color={colors.primary} />
        </TouchableOpacity>

        {/* Settings List Card */}
        <View
          style={[
            styles.listCard,
            {
              backgroundColor: colors.surface,
            },
          ]}
        >
          {/* Account */}
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => toggleSection('account')}
          >
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: colors.surfaceMuted,
                },
              ]}
            >
              <UserIcon size={19} color={colors.textSecondary} />
            </View>
            <View style={styles.rowTextBox}>
              <Text
                style={[
                  styles.rowTitle,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Account
              </Text>
              <Text
                style={[
                  styles.rowSubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Username, bio, profile info
              </Text>
            </View>
          </TouchableOpacity>

          {expandedSection === 'account' ? (
            <View
              style={[
                styles.expandBox,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderBottomColor: colors.divider,
                },
              ]}
            >
              <Text
                style={[
                  styles.label,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Username
              </Text>
              <TextInput
                value={username}
                onChangeText={setUsername}
                placeholder="Your username"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <Text
                style={[
                  styles.label,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Bio / About
              </Text>
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder="Tell others a bit about you..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.input,
                  styles.textarea,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <TouchableOpacity
                disabled={savingProfile}
                onPress={handleSaveProfile}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                  },
                ]}
              >
                {savingProfile ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save profile</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          <View
            style={[
              styles.insetDivider,
              {
                backgroundColor: colors.divider,
              },
            ]}
          />

          {/* Privacy (Private account) */}
          <View style={styles.settingRow}>
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: colors.surfaceMuted,
                },
              ]}
            >
              <LockIcon size={18} color={colors.textSecondary} />
            </View>
            <View style={styles.rowTextBox}>
              <Text
                style={[
                  styles.rowTitle,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Privacy
              </Text>
              <Text
                style={[
                  styles.rowSubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Private account (approve DM requests)
              </Text>
            </View>
            <Switch
              value={Boolean(user?.isPrivateAccount)}
              onValueChange={handleTogglePrivacy}
              trackColor={{
                false: colors.border,
                true: colors.primary,
              }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View
            style={[
              styles.insetDivider,
              {
                backgroundColor: colors.divider,
              },
            ]}
          />

          {/* Blocked contacts */}
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => toggleSection('blocked')}
          >
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: colors.surfaceMuted,
                },
              ]}
            >
              <BanIcon size={19} color={colors.textSecondary} />
            </View>
            <View style={styles.rowTextBox}>
              <Text
                style={[
                  styles.rowTitle,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Blocked contacts
              </Text>
              <Text
                style={[
                  styles.rowSubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                {blockedUsers.length} blocked
              </Text>
            </View>
          </TouchableOpacity>

          {expandedSection === 'blocked' ? (
            <View
              style={[
                styles.expandBox,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderBottomColor: colors.divider,
                },
              ]}
            >
              {loadingBlocked ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : blockedUsers.length === 0 ? (
                <Text
                  style={[
                    styles.emptyText,
                    {
                      color: colors.textSecondary,
                    },
                  ]}
                >
                  No blocked contacts.
                </Text>
              ) : (
                blockedUsers.map(item => {
                  const busy = unblockingId === item.id;
                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.blockedRow,
                        {
                          borderBottomColor: colors.divider,
                        },
                      ]}
                    >
                      <Avatar
                        name={item.username}
                        colorSeed={item.id}
                        size={38}
                        borderColor={colors.surfaceMuted}
                      />
                      <Text
                        style={[
                          styles.blockedName,
                          {
                            color: colors.text,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {item.username}
                      </Text>
                      <TouchableOpacity
                        disabled={busy}
                        onPress={() => handleUnblock(item)}
                        style={[
                          styles.unblockBtn,
                          {
                            backgroundColor: colors.primarySoft,
                          },
                        ]}
                      >
                        {busy ? (
                          <ActivityIndicator
                            size="small"
                            color={colors.primary}
                          />
                        ) : (
                          <Text
                            style={[
                              styles.unblockText,
                              {
                                color: colors.primary,
                              },
                            ]}
                          >
                            Unblock
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </View>
          ) : null}

          <View
            style={[
              styles.insetDivider,
              {
                backgroundColor: colors.divider,
              },
            ]}
          />

          {/* Notification & Call Sounds */}
          <View style={styles.settingRow}>
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: colors.surfaceMuted,
                },
              ]}
            >
              <BellIcon size={19} color={colors.textSecondary} />
            </View>
            <View style={styles.rowTextBox}>
              <Text
                style={[
                  styles.rowTitle,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Notification & Call Sounds
              </Text>
              <Text
                style={[
                  styles.rowSubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Chimes, ringtone, and caller tune
              </Text>
            </View>
            <Switch
              value={soundsOn}
              onValueChange={next => {
                setSoundEnabled(next);
              }}
              trackColor={{
                false: colors.border,
                true: colors.primary,
              }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.testSoundRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={playTestSound}
              style={[
                styles.testSoundBtn,
                {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.primary,
                },
              ]}
            >
              <Text
                style={[
                  styles.testSoundText,
                  {
                    color: colors.primary,
                  },
                ]}
              >
                Test Sound
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                showMessageNotification({
                  title: 'BoomChat',
                  body: 'Lock-screen notifications are working!',
                  force: true,
                });
              }}
              style={[
                styles.testSoundBtn,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.testSoundText,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Test Notification
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={promptDisableBatteryOptimization}
              style={[
                styles.testSoundBtn,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.testSoundText,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Battery Settings
              </Text>
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.insetDivider,
              {
                backgroundColor: colors.divider,
              },
            ]}
          />

          {/* Theme */}
          <View style={styles.settingRow}>
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: colors.surfaceMuted,
                },
              ]}
            >
              {isDark ? (
                <MoonIcon size={18} color={colors.textSecondary} />
              ) : (
                <SunIcon size={19} color={colors.textSecondary} />
              )}
            </View>
            <View style={styles.rowTextBox}>
              <Text
                style={[
                  styles.rowTitle,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Theme
              </Text>
              <Text
                style={[
                  styles.rowSubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                {isDark ? 'Dark mode (WhatsApp Dark)' : 'Light mode'}
              </Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={toggleTheme}
              trackColor={{
                false: colors.border,
                true: colors.primary,
              }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View
            style={[
              styles.insetDivider,
              {
                backgroundColor: colors.divider,
              },
            ]}
          />

          {/* Change Password */}
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => toggleSection('password')}
          >
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: colors.surfaceMuted,
                },
              ]}
            >
              <KeyIcon size={19} color={colors.textSecondary} />
            </View>
            <View style={styles.rowTextBox}>
              <Text
                style={[
                  styles.rowTitle,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Change password
              </Text>
              <Text
                style={[
                  styles.rowSubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Update your login password
              </Text>
            </View>
          </TouchableOpacity>

          {expandedSection === 'password' ? (
            <View
              style={[
                styles.expandBox,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderBottomColor: colors.divider,
                },
              ]}
            >
              <Text
                style={[
                  styles.label,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Current password
              </Text>
              <TextInput
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="Enter current password"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <Text
                style={[
                  styles.label,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                New password (min 6 characters)
              </Text>
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Enter new password"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <TouchableOpacity
                disabled={savingPassword}
                onPress={handleUpdatePassword}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                  },
                ]}
              >
                {savingPassword ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Update password</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          <View
            style={[
              styles.insetDivider,
              {
                backgroundColor: colors.divider,
              },
            ]}
          />

          {/* Logout */}
          <TouchableOpacity style={styles.settingRow} onPress={handleLogout}>
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: colors.dangerSoft,
                },
              ]}
            >
              <LogOutIcon size={19} color={colors.danger} />
            </View>
            <View style={styles.rowTextBox}>
              <Text
                style={[
                  styles.rowTitle,
                  {
                    color: colors.danger,
                  },
                ]}
              >
                Logout
              </Text>
              <Text
                style={[
                  styles.rowSubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Sign out from this device
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backIcon: {
    fontSize: 22,
    fontWeight: '700',
  },
  topBarTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  spacer: {
    width: 38,
  },
  scrollContent: {
    paddingBottom: 32,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 14,
  },
  profileMeta: {
    flex: 1,
    gap: 2,
  },
  profileName: {
    fontSize: 19,
    fontWeight: '700',
  },
  profileBio: {
    fontSize: 14,
  },
  profileEmail: {
    fontSize: 12.5,
  },
  editChevron: {
    fontSize: 19,
    padding: 6,
  },
  listCard: {
    marginTop: 10,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 14,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontSize: 17,
  },
  rowTextBox: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  rowSubtitle: {
    fontSize: 13,
    marginTop: 1,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 70,
    marginRight: 16,
  },
  testSoundRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingLeft: 70,
    paddingRight: 16,
    paddingBottom: 12,
    alignItems: 'center',
  },
  testSoundBtn: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  testSoundText: {
    fontSize: 13,
    fontWeight: '700',
  },
  expandBox: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14.5,
  },
  textarea: {
    minHeight: 68,
    textAlignVertical: 'top',
  },
  primaryBtn: {
    marginTop: 14,
    borderRadius: 22,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 13.5,
    paddingVertical: 4,
  },
  blockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  blockedName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  unblockBtn: {
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 6,
    minWidth: 74,
    alignItems: 'center',
  },
  unblockText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
