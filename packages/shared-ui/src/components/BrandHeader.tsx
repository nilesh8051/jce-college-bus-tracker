import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { JCE_ASSETS, JCE_COLORS, JCE_RADII, JCE_SPACING } from '../theme';

interface BrandHeaderProps {
  title?: string;
  subtitle?: string;
  dark?: boolean;
  isConnected?: boolean;
  lastSyncedAt?: number | null;
  rightSlot?: React.ReactNode;
}

export const BrandHeader: React.FC<BrandHeaderProps> = ({
  title = 'JCE COLLEGE BUS TRACKER',
  subtitle = 'CONNECT • TRACK • ARRIVE',
  dark = false,
  isConnected,
  lastSyncedAt,
  rightSlot,
}) => {
  const syncLabel = lastSyncedAt
    ? `Synced ${new Date(lastSyncedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`
    : null;
  return (
    <View style={[styles.container, dark ? styles.containerDark : styles.containerLight]}>
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <View style={[styles.logoFrame, dark && styles.logoFrameDark]}>
            <Image source={JCE_ASSETS.logo} style={styles.logo} resizeMode="contain" />
          </View>
          <View style={styles.textCol}>
            <Text style={[styles.title, dark && styles.titleDark]} numberOfLines={1}>
              {title}
            </Text>
            <Text style={[styles.subtitle, dark && styles.subtitleDark]} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        </View>
        {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
      </View>

      {typeof isConnected === 'boolean' ? (
        <View
          style={[
            styles.strip,
            isConnected ? styles.stripOnline : styles.stripOffline,
          ]}
        >
          <View
            style={[
              styles.stripDot,
              { backgroundColor: isConnected ? JCE_COLORS.live : JCE_COLORS.danger },
            ]}
          />
          <Text style={[styles.stripText, dark && styles.stripTextDark]}>
            {isConnected ? 'TRANSPORT NETWORK ONLINE' : 'OFFLINE — RECONNECTING TO FIREBASE'}
          </Text>
          {syncLabel ? (
            <Text style={[styles.syncTime, dark && styles.syncTimeDark]}>
              • {syncLabel}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: JCE_SPACING.lg,
    paddingTop: JCE_SPACING.md,
    paddingBottom: JCE_SPACING.sm,
    borderBottomWidth: 1,
  },
  containerLight: {
    backgroundColor: JCE_COLORS.white,
    borderBottomColor: JCE_COLORS.borderLight,
  },
  containerDark: {
    backgroundColor: JCE_COLORS.navy,
    borderBottomColor: 'rgba(30, 58, 138, 0.45)',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  logoFrame: {
    width: 42,
    height: 42,
    borderRadius: JCE_RADII.md,
    backgroundColor: JCE_COLORS.white,
    padding: 3,
    borderWidth: 1.5,
    borderColor: 'rgba(245, 169, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoFrameDark: {
    backgroundColor: JCE_COLORS.white,
  },
  logo: {
    width: '100%',
    height: '100%',
    borderRadius: 8,
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: JCE_COLORS.navy,
    letterSpacing: 0.3,
  },
  titleDark: {
    color: JCE_COLORS.white,
  },
  subtitle: {
    fontSize: 10,
    fontWeight: '700',
    color: JCE_COLORS.goldDark,
    letterSpacing: 1.1,
    marginTop: 1,
  },
  subtitleDark: {
    color: JCE_COLORS.goldBright,
  },
  rightSlot: {
    flexShrink: 0,
  },
  strip: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: JCE_RADII.sm,
  },
  stripOnline: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
  },
  stripOffline: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  stripDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  stripText: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.textSecondary,
    letterSpacing: 0.7,
  },
  stripTextDark: {
    color: JCE_COLORS.darkText,
  },
  syncTime: {
    fontSize: 10,
    fontWeight: '700',
    color: JCE_COLORS.textMuted,
    marginLeft: 'auto',
  },
  syncTimeDark: {
    color: JCE_COLORS.darkMuted,
  },
});
