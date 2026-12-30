import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
const BOOMCHAT_LOGO = require('../../assets/boomchat_icon.png');
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '../api/apiClient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
export function AuthScreen() {
  const { colors, isDark, toggleTheme } = useTheme();
  const {
    login,
    signup,
    verifyOtp,
    resendOtp,
    forgotPassword,
    verifyResetOtp,
    resetPassword,
  } = useAuth();
  const [view, setView] = useState('login');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetOtpVerified, setResetOtpVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  useEffect(() => {
    if (resendCooldown <= 0) {
      return undefined;
    }
    const timer = setInterval(() => {
      setResendCooldown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);
  const switchView = next => {
    setError(null);
    setNotice(null);
    setView(next);
  };
  const handleLogin = async () => {
    setError(null);
    setNotice(null);
    const trimmedId = identifier.trim();
    if (!trimmedId || !password) {
      setError('Enter your email or username and password.');
      return;
    }
    setSubmitting(true);
    try {
      await login({
        identifier: trimmedId,
        password,
      });
    } catch (err) {
      if (err instanceof ApiError && err.requiresVerification) {
        const targetEmail =
          err.data?.email || (trimmedId.includes('@') ? trimmedId : '');
        setEmail(String(targetEmail));
        setOtp('');
        setNotice(
          err.message ||
            'Please verify your email with the OTP code we sent you.',
        );
        setView('verify-otp');
        return;
      }
      setError(err?.message || 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };
  const handleSignup = async () => {
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await signup({
        email: trimmedEmail,
        username: username.trim() || undefined,
        password,
      });
      setEmail(result.email || trimmedEmail);
      setOtp('');
      setNotice(
        result.message ||
          `We sent a verification code to ${result.email || trimmedEmail}.`,
      );
      setResendCooldown(30);
      setView('verify-otp');
    } catch (err) {
      setError(err?.message || 'Signup failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };
  const handleVerifyOtp = async () => {
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError('Please enter the email address to verify.');
      return;
    }
    if (!otp.trim()) {
      setError('Please enter the OTP code.');
      return;
    }
    setSubmitting(true);
    try {
      await verifyOtp({
        email: email.trim(),
        otp: otp.trim(),
      });
    } catch (err) {
      setError(err?.message || 'Invalid or expired OTP code.');
    } finally {
      setSubmitting(false);
    }
  };
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || !email.trim()) {
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const result = await resendOtp(email.trim());
      setResendCooldown(result.retryAfterSeconds ?? 30);
      setNotice(result.message || 'A new OTP code has been sent.');
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 429 &&
        err.retryAfterSeconds
      ) {
        setResendCooldown(err.retryAfterSeconds);
        setError(`Please wait ${err.retryAfterSeconds}s before resending OTP.`);
      } else {
        setError(err?.message || 'Could not resend OTP right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };
  const handleForgotPassword = async () => {
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter your account email address.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await forgotPassword(trimmedEmail);
      setOtp('');
      setNewPassword('');
      setResetOtpVerified(false);
      setNotice(
        result.message || 'A password reset code has been sent to your email.',
      );
      setView('reset-password');
    } catch (err) {
      setError(err?.message || 'Could not send reset code.');
    } finally {
      setSubmitting(false);
    }
  };
  const handleVerifyResetOtp = async () => {
    setError(null);
    setNotice(null);
    if (!otp.trim()) {
      setError('Enter the reset OTP code first.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await verifyResetOtp({
        email: email.trim(),
        otp: otp.trim(),
      });
      setResetOtpVerified(true);
      setNotice(result.message || 'Code verified! Now set your new password.');
    } catch (err) {
      setError(err?.message || 'Invalid reset code.');
    } finally {
      setSubmitting(false);
    }
  };
  const handleResetPassword = async () => {
    setError(null);
    setNotice(null);
    if (!email.trim() || !otp.trim()) {
      setError('Email and reset OTP code are required.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await resetPassword({
        email: email.trim(),
        otp: otp.trim(),
        newPassword,
      });
      setIdentifier(email.trim());
      setPassword('');
      setNewPassword('');
      setOtp('');
      setResetOtpVerified(false);
      setNotice(
        result.message || 'Password reset successfully. Please sign in.',
      );
      setView('login');
    } catch (err) {
      setError(err?.message || 'Could not reset password.');
    } finally {
      setSubmitting(false);
    }
  };
  const titleMap = {
    login: {
      title: 'BoomChat',
      subtitle: 'Simple, fast, private messaging',
    },
    signup: {
      title: 'Create account',
      subtitle: 'Sign up with your email to start chatting',
    },
    'verify-otp': {
      title: 'Verify your email',
      subtitle: 'Enter the 6-digit code sent to your inbox',
    },
    'forgot-password': {
      title: 'Reset password',
      subtitle: 'Enter your email and we will send a code',
    },
    'reset-password': {
      title: 'Set new password',
      subtitle: 'Verify the OTP code and pick a new password',
    },
  };
  return (
    <SafeAreaView
      style={[
        styles.safe,
        {
          backgroundColor: colors.background,
        },
      ]}
    >
      <TouchableOpacity
        onPress={toggleTheme}
        style={[
          styles.themeCornerBtn,
          {
            backgroundColor: colors.surface,
          },
        ]}
      >
        <Text style={styles.themeCornerText}>{isDark ? '☀' : '☾'}</Text>
      </TouchableOpacity>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Centered WhatsApp-style Brand Hero */}
          <View style={styles.hero}>
            <View style={styles.logoWrap}>
              <Image
                source={BOOMCHAT_LOGO}
                style={styles.logoImage}
                resizeMode="contain"
              />
            </View>
            <Text
              style={[
                styles.heroTitle,
                {
                  color: colors.text,
                },
              ]}
            >
              {titleMap[view].title}
            </Text>
            <Text
              style={[
                styles.heroSubtitle,
                {
                  color: colors.textSecondary,
                },
              ]}
            >
              {titleMap[view].subtitle}
            </Text>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
              },
              !isDark && styles.cardShadow,
            ]}
          >
            {view === 'login' || view === 'signup' ? (
              <View
                style={[
                  styles.segment,
                  {
                    backgroundColor: colors.surfaceMuted,
                  },
                ]}
              >
                <TouchableOpacity
                  style={[
                    styles.segmentBtn,
                    view === 'login' && {
                      backgroundColor: colors.primary,
                    },
                  ]}
                  onPress={() => switchView('login')}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color:
                          view === 'login' ? '#FFFFFF' : colors.textSecondary,
                      },
                    ]}
                  >
                    Login
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.segmentBtn,
                    view === 'signup' && {
                      backgroundColor: colors.primary,
                    },
                  ]}
                  onPress={() => switchView('signup')}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color:
                          view === 'signup' ? '#FFFFFF' : colors.textSecondary,
                      },
                    ]}
                  >
                    Sign Up
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {error ? (
              <View
                style={[
                  styles.banner,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.danger,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.bannerText,
                    {
                      color: colors.danger,
                    },
                  ]}
                >
                  {error}
                </Text>
              </View>
            ) : null}

            {notice ? (
              <View
                style={[
                  styles.banner,
                  {
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.primary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.bannerText,
                    {
                      color: colors.primary,
                    },
                  ]}
                >
                  {notice}
                </Text>
              </View>
            ) : null}

            {view === 'login' ? (
              <>
                <Text
                  style={[
                    styles.label,
                    {
                      color: colors.textSecondary,
                    },
                  ]}
                >
                  Email or username
                </Text>
                <TextInput
                  value={identifier}
                  onChangeText={setIdentifier}
                  placeholder="alice or alice@example.com"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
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
                  Password
                </Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Enter your password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      color: colors.text,
                      borderColor: colors.border,
                    },
                  ]}
                />

                <TouchableOpacity
                  onPress={() => switchView('forgot-password')}
                  style={styles.inlineLinkRight}
                >
                  <Text
                    style={[
                      styles.linkText,
                      {
                        color: colors.primary,
                      },
                    ]}
                  >
                    Forgot password?
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={submitting}
                  onPress={handleLogin}
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: colors.primary,
                    },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Sign In</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : null}

            {view === 'signup' ? (
              <>
                <Text
                  style={[
                    styles.label,
                    {
                      color: colors.textSecondary,
                    },
                  ]}
                >
                  Email address
                </Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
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
                  Username (optional)
                </Text>
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  placeholder="Pick a display name"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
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
                  Password (min 6 characters)
                </Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Create a password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      color: colors.text,
                      borderColor: colors.border,
                    },
                  ]}
                />

                <TouchableOpacity
                  disabled={submitting}
                  onPress={handleSignup}
                  style={[
                    styles.primaryBtn,
                    styles.mt18,
                    {
                      backgroundColor: colors.primary,
                    },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Continue</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : null}

            {view === 'verify-otp' ? (
              <>
                <Text
                  style={[
                    styles.label,
                    {
                      color: colors.textSecondary,
                    },
                  ]}
                >
                  Email address
                </Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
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
                  Verification code
                </Text>
                <TextInput
                  value={otp}
                  onChangeText={setOtp}
                  placeholder="• • • • • •"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  maxLength={8}
                  style={[
                    styles.otpInput,
                    {
                      backgroundColor: colors.surfaceMuted,
                      color: colors.text,
                      borderColor: colors.primary,
                    },
                  ]}
                />

                <TouchableOpacity
                  disabled={submitting}
                  onPress={handleVerifyOtp}
                  style={[
                    styles.primaryBtn,
                    styles.mt18,
                    {
                      backgroundColor: colors.primary,
                    },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Verify Email</Text>
                  )}
                </TouchableOpacity>

                <View style={styles.footerActions}>
                  <TouchableOpacity
                    disabled={resendCooldown > 0 || submitting}
                    onPress={handleResendOtp}
                  >
                    <Text
                      style={[
                        styles.linkText,
                        {
                          color:
                            resendCooldown > 0
                              ? colors.textMuted
                              : colors.primary,
                        },
                      ]}
                    >
                      {resendCooldown > 0
                        ? `Resend code in ${resendCooldown}s`
                        : 'Resend code'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => switchView('login')}>
                    <Text
                      style={[
                        styles.linkText,
                        {
                          color: colors.textSecondary,
                        },
                      ]}
                    >
                      Back to Login
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}

            {view === 'forgot-password' ? (
              <>
                <Text
                  style={[
                    styles.label,
                    {
                      color: colors.textSecondary,
                    },
                  ]}
                >
                  Account email
                </Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      color: colors.text,
                      borderColor: colors.border,
                    },
                  ]}
                />

                <TouchableOpacity
                  disabled={submitting}
                  onPress={handleForgotPassword}
                  style={[
                    styles.primaryBtn,
                    styles.mt18,
                    {
                      backgroundColor: colors.primary,
                    },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Send Reset Code</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => switchView('login')}
                  style={styles.centerLink}
                >
                  <Text
                    style={[
                      styles.linkText,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                  >
                    Back to Login
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}

            {view === 'reset-password' ? (
              <>
                <Text
                  style={[
                    styles.label,
                    {
                      color: colors.textSecondary,
                    },
                  ]}
                >
                  Email address
                </Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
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
                  Reset OTP code
                </Text>
                <View style={styles.otpVerifyRow}>
                  <TextInput
                    value={otp}
                    onChangeText={value => {
                      setOtp(value);
                      setResetOtpVerified(false);
                    }}
                    placeholder="123456"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={8}
                    style={[
                      styles.input,
                      styles.flex,
                      {
                        backgroundColor: colors.surfaceMuted,
                        color: colors.text,
                        borderColor: resetOtpVerified
                          ? colors.primary
                          : colors.border,
                      },
                    ]}
                  />
                  <TouchableOpacity
                    disabled={submitting || !otp.trim()}
                    onPress={handleVerifyResetOtp}
                    style={[
                      styles.verifySmallBtn,
                      {
                        backgroundColor: resetOtpVerified
                          ? colors.primary
                          : colors.primarySoft,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.verifySmallText,
                        {
                          color: resetOtpVerified ? '#FFFFFF' : colors.primary,
                        },
                      ]}
                    >
                      {resetOtpVerified ? 'Verified' : 'Verify'}
                    </Text>
                  </TouchableOpacity>
                </View>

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
                      backgroundColor: colors.surfaceMuted,
                      color: colors.text,
                      borderColor: colors.border,
                    },
                  ]}
                />

                <TouchableOpacity
                  disabled={submitting}
                  onPress={handleResetPassword}
                  style={[
                    styles.primaryBtn,
                    styles.mt18,
                    {
                      backgroundColor: colors.primary,
                    },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Reset Password</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => switchView('login')}
                  style={styles.centerLink}
                >
                  <Text
                    style={[
                      styles.linkText,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                  >
                    Back to Login
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  themeCornerBtn: {
    position: 'absolute',
    top: 46,
    right: 18,
    zIndex: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeCornerText: {
    fontSize: 17,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  hero: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoWrap: {
    width: 82,
    height: 82,
    borderRadius: 20,
    marginBottom: 14,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.28,
    shadowRadius: 8,
  },
  logoImage: {
    width: 82,
    height: 82,
    borderRadius: 20,
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  heroSubtitle: {
    fontSize: 14.5,
    marginTop: 4,
    textAlign: 'center',
  },
  card: {
    borderRadius: 20,
    padding: 20,
  },
  cardShadow: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E9EDEF',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.06,
    shadowRadius: 10,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: 24,
    padding: 4,
    marginBottom: 16,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 20,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
  },
  banner: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  bannerText: {
    fontSize: 13,
    fontWeight: '600',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 12,
    fontSize: 15.5,
  },
  otpInput: {
    borderWidth: 1.5,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 10,
    textAlign: 'center',
  },
  otpVerifyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  verifySmallBtn: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifySmallText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  inlineLinkRight: {
    alignSelf: 'flex-end',
    marginTop: 10,
    marginBottom: 16,
  },
  linkText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  primaryBtn: {
    borderRadius: 26,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  mt18: {
    marginTop: 18,
  },
  footerActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 18,
  },
  centerLink: {
    alignSelf: 'center',
    marginTop: 16,
  },
});
