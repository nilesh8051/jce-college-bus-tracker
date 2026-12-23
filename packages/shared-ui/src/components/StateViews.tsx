import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { JCE_COLORS, JCE_RADII, JCE_SPACING } from '../theme';

export const LoadingState: React.FC<{ message?: string; dark?: boolean }> = ({
  message = 'Loading campus transit data...',
  dark = false,
}) => (
  <View style={styles.centerBox}>
    <ActivityIndicator size="large" color={JCE_COLORS.gold} />
    <Text style={[styles.centerText, dark && styles.darkText]}>{message}</Text>
  </View>
);

export const ErrorBanner: React.FC<{
  message: string;
  tone?: 'error' | 'warning';
  onRetry?: () => void;
}> = ({ message, tone = 'error', onRetry }) => (
  <View
    style={[
      styles.banner,
      tone === 'warning' ? styles.bannerWarn : styles.bannerErr,
    ]}
  >
    <Text
      style={[
        styles.bannerText,
        tone === 'warning' ? styles.bannerWarnText : styles.bannerErrText,
      ]}
    >
      {message}
    </Text>
    {onRetry ? (
      <TouchableOpacity onPress={onRetry} style={styles.retryBtn}>
        <Text style={styles.retryText}>Retry</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

export const OfflineBanner: React.FC<{
  visible: boolean;
  message?: string;
}> = ({
  visible,
  message = 'No internet connection — please connect to the internet.',
}) => {
  if (!visible) return null;
  return (
    <View style={styles.offlineBanner} accessibilityRole="alert">
      <View style={styles.offlineDot} />
      <Text style={styles.offlineBannerText}>{message}</Text>
    </View>
  );
};

export const EmptyState: React.FC<{
  title: string;
  subtitle?: string;
  dark?: boolean;
}> = ({ title, subtitle, dark = false }) => (
  <View style={styles.centerBox}>
    <Text style={[styles.emptyTitle, dark && styles.darkText]}>{title}</Text>
    {subtitle ? (
      <Text style={[styles.emptySub, dark && styles.darkMuted]}>{subtitle}</Text>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  centerBox: {
    padding: JCE_SPACING.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  centerText: {
    fontSize: 13,
    fontWeight: '600',
    color: JCE_COLORS.textMuted,
    textAlign: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13,
    color: JCE_COLORS.textMuted,
    textAlign: 'center',
  },
  darkText: {
    color: JCE_COLORS.darkText,
  },
  darkMuted: {
    color: JCE_COLORS.darkMuted,
  },
  banner: {
    borderRadius: JCE_RADII.md,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  bannerErr: {
    backgroundColor: JCE_COLORS.dangerBg,
    borderColor: 'rgba(239, 68, 68, 0.35)',
  },
  bannerWarn: {
    backgroundColor: JCE_COLORS.staleBg,
    borderColor: JCE_COLORS.staleBorder,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  bannerErrText: {
    color: JCE_COLORS.dangerText,
  },
  bannerWarnText: {
    color: JCE_COLORS.staleText,
  },
  retryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: JCE_RADII.sm,
    backgroundColor: JCE_COLORS.navy,
  },
  retryText: {
    color: JCE_COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  offlineBanner: {
    backgroundColor: '#991B1B',
    borderBottomWidth: 1,
    borderBottomColor: '#EF4444',
    paddingHorizontal: JCE_SPACING.lg,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  offlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FCA5A5',
  },
  offlineBannerText: {
    color: JCE_COLORS.white,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
    flexShrink: 1,
  },
});
