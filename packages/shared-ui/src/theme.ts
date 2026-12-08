export const JCE_COLORS = {
  // Core JCE Brand Palette
  navyDark: '#070E1E',
  navy: '#0B152D',
  navyDeep: '#071426',
  navyCard: '#111E3F',
  navySurface: '#182D5A',
  blue: '#1E40AF',
  blueLight: '#2563EB',
  blueSubtle: '#EFF6FF',
  gold: '#F5A900',
  goldBright: '#F59E0B',
  goldDark: '#D97706',
  goldLight: '#FEF3C7',

  // Status Palette
  live: '#10B981',
  liveBg: '#ECFDF5',
  liveBorder: 'rgba(16, 185, 129, 0.35)',
  liveText: '#065F46',

  stale: '#F59E0B',
  staleBg: '#FFFBEB',
  staleBorder: 'rgba(245, 158, 11, 0.35)',
  staleText: '#92400E',

  offline: '#64748B',
  offlineBg: '#F1F5F9',
  offlineBorder: '#CBD5E1',
  offlineText: '#475569',

  danger: '#EF4444',
  dangerDark: '#DC2626',
  dangerBg: '#FEF2F2',
  dangerText: '#991B1B',

  // Light Surface Tokens (Student & Admin)
  bgPage: '#F6F8FC',
  bgCard: '#FFFFFF',
  bgSubtle: '#F1F5F9',
  borderLight: '#E2E8F0',
  borderStrong: '#CBD5E1',
  textPrimary: '#0B1730',
  textSecondary: '#334155',
  textMuted: '#64748B',
  white: '#FFFFFF',

  // Dark Cockpit Tokens (Driver App)
  darkBg: '#070E1E',
  darkCard: '#0F172A',
  darkElevated: '#1E293B',
  darkBorder: '#334155',
  darkText: '#F8FAFC',
  darkMuted: '#94A3B8',
} as const;

export const JCE_SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const JCE_RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

export const JCE_ASSETS = {
  logo: require('../assets/logo.png'),
  brandLogo: require('../assets/jce-bus-tracker-logo.png'),
  collegeBus: require('../assets/college-bus.png'),
  busMarker: require('../assets/bus-marker.png'),
  busTopLive: require('../assets/bus-top-live.png'),
  busTopStale: require('../assets/bus-top-stale.png'),
  busTopOffline: require('../assets/bus-top-offline.png'),
};
