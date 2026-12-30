export type ThemeMode = 'light' | 'dark';

export interface ThemeColors {
  mode: ThemeMode;
  primary: string;
  primaryDark: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  readTick: string;
  sentTick: string;

  background: string;
  chatBackground: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  divider: string;

  text: string;
  textSecondary: string;
  textMuted: string;
  textOnPrimary: string;
  headerTitle: string;

  bubbleOwn: string;
  bubbleOwnText: string;
  bubbleOwnMeta: string;
  bubbleOwnQuoteBg: string;
  bubbleOther: string;
  bubbleOtherText: string;
  bubbleOtherMeta: string;
  bubbleOtherQuoteBg: string;
  bubbleBorder: string;

  pillBg: string;
  pillText: string;
  inputBg: string;
  composerBg: string;
  headerBg: string;
  overlay: string;
  unreadBadgeBg: string;
  unreadBadgeText: string;
  chipActiveBg: string;
  chipActiveText: string;
  chipInactiveBg: string;
  chipInactiveText: string;
  fabBg: string;
  fabPressedBg: string;
  statusBarStyle: 'light-content' | 'dark-content';
}

export const darkColors: ThemeColors = {
  mode: 'dark',
  primary: '#00A884',
  primaryDark: '#008F6F',
  primarySoft: '#0A332C',
  accent: '#00A884',
  accentSoft: '#0A332C',
  danger: '#F15C6D',
  dangerSoft: 'rgba(241, 92, 109, 0.14)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.15)',
  readTick: '#53BDEB',
  sentTick: '#8696A0',

  background: '#0B141A',
  chatBackground: '#0D1418',
  surface: '#202C33',
  surfaceElevated: '#233138',
  surfaceMuted: '#182229',
  border: '#222E35',
  divider: '#222E35',

  text: '#E9EDEF',
  textSecondary: '#8696A0',
  textMuted: '#667781',
  textOnPrimary: '#FFFFFF',
  headerTitle: '#E9EDEF',

  bubbleOwn: '#005C4B',
  bubbleOwnText: '#E9EDEF',
  bubbleOwnMeta: 'rgba(233, 237, 239, 0.65)',
  bubbleOwnQuoteBg: 'rgba(11, 20, 26, 0.35)',
  bubbleOther: '#202C33',
  bubbleOtherText: '#E9EDEF',
  bubbleOtherMeta: '#8696A0',
  bubbleOtherQuoteBg: 'rgba(11, 20, 26, 0.38)',
  bubbleBorder: 'transparent',

  pillBg: '#182229',
  pillText: '#8696A0',
  inputBg: '#202C33',
  composerBg: '#2A3942',
  headerBg: '#202C33',
  overlay: 'rgba(11, 20, 26, 0.72)',
  unreadBadgeBg: '#00A884',
  unreadBadgeText: '#0B141A',
  chipActiveBg: '#0A332C',
  chipActiveText: '#00A884',
  chipInactiveBg: '#202C33',
  chipInactiveText: '#8696A0',
  fabBg: '#00A884',
  fabPressedBg: '#008F6F',
  statusBarStyle: 'light-content',
};

export const lightColors: ThemeColors = {
  mode: 'light',
  primary: '#00A884',
  primaryDark: '#008F6F',
  primarySoft: '#D9FDD3',
  accent: '#25D366',
  accentSoft: '#D9FDD3',
  danger: '#EA0038',
  dangerSoft: 'rgba(234, 0, 56, 0.09)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  readTick: '#53BDEB',
  sentTick: '#667781',

  background: '#FFFFFF',
  chatBackground: '#EFEAE2',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#F0F2F5',
  border: '#E9EDEF',
  divider: '#F0F2F5',

  text: '#111B21',
  textSecondary: '#667781',
  textMuted: '#8696A0',
  textOnPrimary: '#FFFFFF',
  headerTitle: '#00A884',

  bubbleOwn: '#D9FDD3',
  bubbleOwnText: '#111B21',
  bubbleOwnMeta: '#667781',
  bubbleOwnQuoteBg: 'rgba(0, 0, 0, 0.05)',
  bubbleOther: '#FFFFFF',
  bubbleOtherText: '#111B21',
  bubbleOtherMeta: '#667781',
  bubbleOtherQuoteBg: '#F0F2F5',
  bubbleBorder: 'transparent',

  pillBg: '#FFFFFF',
  pillText: '#54656F',
  inputBg: '#F0F2F5',
  composerBg: '#FFFFFF',
  headerBg: '#FFFFFF',
  overlay: 'rgba(17, 27, 33, 0.5)',
  unreadBadgeBg: '#25D366',
  unreadBadgeText: '#FFFFFF',
  chipActiveBg: '#D9FDD3',
  chipActiveText: '#00A884',
  chipInactiveBg: '#F0F2F5',
  chipInactiveText: '#54656F',
  fabBg: '#00A884',
  fabPressedBg: '#008F6F',
  statusBarStyle: 'dark-content',
};

export const AVATAR_PALETTE = [
  '#00A884',
  '#027EB5',
  '#8E44AD',
  '#E67E22',
  '#E91E63',
  '#2E7D32',
  '#5C6BC0',
  '#00897B',
  '#D84315',
  '#1E88E5',
];

export const GROUP_SENDER_DARK_PALETTE = [
  '#53BDEB',
  '#25D366',
  '#FFBC38',
  '#F15C6D',
  '#B486F7',
  '#4FD1C5',
  '#FB923C',
  '#F472B6',
];

export const GROUP_SENDER_LIGHT_PALETTE = [
  '#027EB5',
  '#008F6F',
  '#C27803',
  '#D93848',
  '#7C3AED',
  '#0F766E',
  '#C2410C',
  '#BE185D',
];

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'dark' ? darkColors : lightColors;
}
