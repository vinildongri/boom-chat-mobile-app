import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  apiClient,
  setApiToken,
  setUnauthorizedHandler,
} from '../api/apiClient';
import { STORAGE_KEYS } from '../config';
import { clearAllChatCache, hydrateChatCache } from '../utils/chatCache';
import { normalizeUser } from '../utils/normalize';
import {
  registerDevicePushToken,
  subscribeForegroundPushTokenRefresh,
  unregisterDevicePushToken,
} from '../utils/pushService';
const AuthContext = createContext(undefined);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isHydrating, setIsHydrating] = useState(true);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const clearSession = useCallback(async () => {
    setApiToken(null);
    if (mountedRef.current) {
      setToken(null);
      setUser(null);
    }
    await clearAllChatCache();
    try {
      await AsyncStorage.removeMany([
        STORAGE_KEYS.ACCESS_TOKEN,
        STORAGE_KEYS.USER,
      ]);
    } catch {
      await AsyncStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN).catch(() => {});
      await AsyncStorage.removeItem(STORAGE_KEYS.USER).catch(() => {});
    }
  }, []);
  const persistSession = useCallback(async (nextToken, nextUser) => {
    setApiToken(nextToken);
    if (mountedRef.current) {
      setToken(nextToken);
      setUser(nextUser);
    }
    try {
      await AsyncStorage.setMany({
        [STORAGE_KEYS.ACCESS_TOKEN]: nextToken,
        [STORAGE_KEYS.USER]: JSON.stringify(nextUser),
      });
    } catch {
      await AsyncStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, nextToken).catch(
        () => {},
      );
      await AsyncStorage.setItem(
        STORAGE_KEYS.USER,
        JSON.stringify(nextUser),
      ).catch(() => {});
    }
  }, []);
  const persistUser = useCallback(async nextUser => {
    if (mountedRef.current) {
      setUser(nextUser);
    }
    await AsyncStorage.setItem(
      STORAGE_KEYS.USER,
      JSON.stringify(nextUser),
    ).catch(() => {});
  }, []);
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [clearSession]);
  useEffect(() => {
    let active = true;
    async function hydrate() {
      try {
        const storedToken = await AsyncStorage.getItem(
          STORAGE_KEYS.ACCESS_TOKEN,
        );
        const storedUserJson = await AsyncStorage.getItem(STORAGE_KEYS.USER);
        if (!storedToken) {
          return;
        }
        setApiToken(storedToken);
        await hydrateChatCache();
        if (active) {
          setToken(storedToken);
        }
        if (storedUserJson) {
          try {
            const parsed = JSON.parse(storedUserJson);
            if (active) {
              setUser(normalizeUser(parsed));
            }
          } catch {
            // Ignore malformed cached user.
          }
        }

        // Refresh user from backend; 401 automatically triggers clearSession.
        try {
          const data = await apiClient.get('/auth/me', {
            token: storedToken,
          });
          if (data?.user && active) {
            const freshUser = normalizeUser(data.user);
            await persistUser(freshUser);
          }
          registerDevicePushToken(storedToken).catch(() => {});
        } catch {
          // Keep cached session if offline / server temporarily unreachable.
        }
      } finally {
        if (active) {
          setIsHydrating(false);
        }
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, [persistUser]);
  const signup = useCallback(async input => {
    const payload = {
      email: input.email.trim().toLowerCase(),
      password: input.password,
    };
    const trimmedUsername = input.username?.trim();
    if (trimmedUsername) {
      payload.username = trimmedUsername;
    }
    const data = await apiClient.post('/auth/signup', payload, {
      skipAuth: true,
    });
    return {
      requiresVerification: Boolean(data?.requiresVerification ?? true),
      email: String(data?.email ?? payload.email),
      user: data?.user ? normalizeUser(data.user) : undefined,
      message: data?.message ? String(data.message) : undefined,
    };
  }, []);
  const verifyOtp = useCallback(
    async input => {
      const data = await apiClient.post(
        '/auth/verify-otp',
        {
          email: input.email.trim().toLowerCase(),
          otp: input.otp.trim(),
        },
        {
          skipAuth: true,
        },
      );
      if (!data?.token || !data?.user) {
        throw new Error('Verification response did not include session token.');
      }
      const verifiedUser = normalizeUser(data.user);
      await persistSession(String(data.token), verifiedUser);
      registerDevicePushToken(String(data.token)).catch(() => {});
      return verifiedUser;
    },
    [persistSession],
  );
  const resendOtp = useCallback(async email => {
    const data = await apiClient.post(
      '/auth/resend-otp',
      {
        email: email.trim().toLowerCase(),
      },
      {
        skipAuth: true,
      },
    );
    return {
      message: data?.message ? String(data.message) : undefined,
      retryAfterSeconds:
        typeof data?.retryAfterSeconds === 'number'
          ? data.retryAfterSeconds
          : undefined,
    };
  }, []);
  const login = useCallback(
    async input => {
      const data = await apiClient.post(
        '/auth/login',
        {
          identifier: input.identifier.trim(),
          password: input.password,
        },
        {
          skipAuth: true,
          skipUnauthorizedHandler: true,
        },
      );
      if (!data?.token || !data?.user) {
        throw new Error('Login response did not include session token.');
      }
      const loggedInUser = normalizeUser(data.user);
      await persistSession(String(data.token), loggedInUser);
      registerDevicePushToken(String(data.token)).catch(() => {});
      return loggedInUser;
    },
    [persistSession],
  );
  useEffect(() => {
    if (!token) {
      return undefined;
    }
    return subscribeForegroundPushTokenRefresh();
  }, [token]);
  const logout = useCallback(async () => {
    try {
      if (token) {
        await unregisterDevicePushToken(token);
        await apiClient.post(
          '/auth/logout',
          {},
          {
            token,
            skipUnauthorizedHandler: true,
          },
        );
      }
    } catch {
      // Clear local session regardless of server logout response.
    } finally {
      await clearSession();
    }
  }, [clearSession, token]);
  const forgotPassword = useCallback(async email => {
    const data = await apiClient.post(
      '/auth/forgot-password',
      {
        email: email.trim().toLowerCase(),
      },
      {
        skipAuth: true,
      },
    );
    return {
      message: data?.message ? String(data.message) : undefined,
    };
  }, []);
  const verifyResetOtp = useCallback(async input => {
    const data = await apiClient.post(
      '/auth/verify-reset-otp',
      {
        email: input.email.trim().toLowerCase(),
        otp: input.otp.trim(),
      },
      {
        skipAuth: true,
      },
    );
    return {
      message: data?.message ? String(data.message) : undefined,
    };
  }, []);
  const resetPassword = useCallback(async input => {
    const data = await apiClient.post(
      '/auth/reset-password',
      {
        email: input.email.trim().toLowerCase(),
        otp: input.otp.trim(),
        newPassword: input.newPassword,
      },
      {
        skipAuth: true,
      },
    );
    return {
      message: data?.message ? String(data.message) : undefined,
    };
  }, []);
  const updatePassword = useCallback(
    async input => {
      const data = await apiClient.patch('/auth/update-password', {
        currentPassword: input.currentPassword,
        newPassword: input.newPassword,
      });
      if (data?.token && data?.user) {
        const nextUser = normalizeUser(data.user);
        await persistSession(String(data.token), nextUser);
        return nextUser;
      }
      if (data?.token && user) {
        await persistSession(String(data.token), user);
        return user;
      }
      throw new Error('Password updated, please sign in again.');
    },
    [persistSession, user],
  );
  const updateProfile = useCallback(
    async input => {
      const payload = {};
      if (input.username !== undefined) {
        payload.username = input.username.trim();
      }
      if (input.bio !== undefined) {
        payload.bio = input.bio.trim();
      }
      if (input.isPrivateAccount !== undefined) {
        payload.isPrivateAccount = input.isPrivateAccount;
      }
      const data = await apiClient.put('/auth/profile', payload);
      const nextUser = normalizeUser(
        data?.user ?? {
          ...user,
          ...payload,
        },
      );
      await persistUser(nextUser);
      return nextUser;
    },
    [persistUser, user],
  );
  const updatePrivacy = useCallback(
    async isPrivateAccount => {
      const data = await apiClient.patch('/users/privacy', {
        isPrivateAccount,
      });
      const nextUser = normalizeUser(
        data?.user ?? {
          ...user,
          isPrivateAccount,
        },
      );
      await persistUser(nextUser);
      return nextUser;
    },
    [persistUser, user],
  );
  const refreshMe = useCallback(async () => {
    if (!token) {
      return null;
    }
    const data = await apiClient.get('/auth/me');
    if (data?.user) {
      const freshUser = normalizeUser(data.user);
      await persistUser(freshUser);
      return freshUser;
    }
    return user;
  }, [persistUser, token, user]);
  const value = useMemo(
    () => ({
      user,
      token,
      isHydrating,
      isAuthenticated: Boolean(token && user),
      signup,
      verifyOtp,
      resendOtp,
      login,
      logout,
      forgotPassword,
      verifyResetOtp,
      resetPassword,
      updatePassword,
      updateProfile,
      updatePrivacy,
      refreshMe,
    }),
    [
      user,
      token,
      isHydrating,
      signup,
      verifyOtp,
      resendOtp,
      login,
      logout,
      forgotPassword,
      verifyResetOtp,
      resetPassword,
      updatePassword,
      updateProfile,
      updatePrivacy,
      refreshMe,
    ],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
