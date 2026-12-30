import React, { useEffect } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
const BOOMCHAT_LOGO = require('../../assets/boomchat_icon.png');
import {
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { CallModal } from '../components/CallModal';
import { ToastBanner } from '../components/ToastBanner';
import { useAuth } from '../context/AuthContext';
import { useCall } from '../context/CallContext';
import { useTheme } from '../context/ThemeContext';
import { AuthScreen } from '../screens/AuthScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { ChatsScreen } from '../screens/ChatsScreen';
import { ContactInfoScreen } from '../screens/ContactInfoScreen';
import { DiscoverGroupsScreen } from '../screens/DiscoverGroupsScreen';
import { GroupInfoScreen } from '../screens/GroupInfoScreen';
import { RequestsScreen } from '../screens/RequestsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { subscribeNotificationEvents } from '../utils/notifications';
const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef();
export function AppNavigator() {
  const { isAuthenticated, isHydrating } = useAuth();
  const { acceptIncomingCall, declineIncomingCall } = useCall();
  const { colors, isDark } = useTheme();
  useEffect(() => {
    if (!isAuthenticated) {
      return undefined;
    }
    return subscribeNotificationEvents(payload => {
      if (payload.kind === 'call') {
        if (payload.action === 'accept') {
          acceptIncomingCall();
        } else if (payload.action === 'decline') {
          declineIncomingCall();
        }
        return;
      }
      if (!navigationRef.isReady()) {
        return;
      }
      if (payload.kind === 'request' && !payload.roomId) {
        navigationRef.navigate('Requests');
        return;
      }
      if (payload.roomId) {
        navigationRef.navigate('Chat', {
          roomId: payload.roomId,
          roomName: payload.roomName,
        });
      }
    });
  }, [acceptIncomingCall, declineIncomingCall, isAuthenticated]);
  if (isHydrating) {
    return (
      <View
        style={[
          styles.splash,
          {
            backgroundColor: colors.background,
          },
        ]}
      >
        <Image
          source={BOOMCHAT_LOGO}
          style={styles.logoImage}
          resizeMode="contain"
        />
        <Text
          style={[
            styles.brandTitle,
            {
              color: colors.text,
            },
          ]}
        >
          BoomChat
        </Text>
        <ActivityIndicator
          size="large"
          color={colors.primary}
          style={styles.spinner}
        />
      </View>
    );
  }
  const baseTheme = isDark ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.headerBg,
      text: colors.text,
      border: colors.border,
      notification: colors.accent,
    },
  };
  const handlePressToast = (roomId, roomName, kind) => {
    if (!navigationRef.isReady() || !isAuthenticated) {
      return;
    }
    if (kind === 'request' && !roomId) {
      navigationRef.navigate('Requests');
      return;
    }
    if (roomId) {
      navigationRef.navigate('Chat', {
        roomId,
        roomName,
      });
    }
  };
  return (
    <View style={styles.root}>
      <NavigationContainer ref={navigationRef} theme={navigationTheme}>
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
          }}
        >
          {!isAuthenticated ? (
            <Stack.Screen name="Auth" component={AuthScreen} />
          ) : (
            <>
              <Stack.Screen name="Chats" component={ChatsScreen} />
              <Stack.Screen name="Chat" component={ChatScreen} />
              <Stack.Screen
                name="DiscoverGroups"
                component={DiscoverGroupsScreen}
              />
              <Stack.Screen name="Requests" component={RequestsScreen} />
              <Stack.Screen name="GroupInfo" component={GroupInfoScreen} />
              <Stack.Screen name="ContactInfo" component={ContactInfoScreen} />
              <Stack.Screen name="Settings" component={SettingsScreen} />
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>
      {isAuthenticated ? (
        <>
          <ToastBanner onPressToast={handlePressToast} />
          <CallModal />
        </>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  logoImage: {
    width: 88,
    height: 88,
    borderRadius: 22,
  },
  brandTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  spinner: {
    marginTop: 8,
  },
});
