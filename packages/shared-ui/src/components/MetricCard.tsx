import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { JCE_COLORS, JCE_RADII, JCE_SPACING } from '../theme';

interface MetricCardProps {
  badge: string;
  value: string | number;
  subtext: string;
  tone?: 'navy' | 'live' | 'stale' | 'offline' | 'blue';
  dark?: boolean;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  badge,
  value,
  subtext,
  tone = 'navy',
  dark = false,
}) => {
  const accentColor =
    tone === 'live'
      ? JCE_COLORS.live
      : tone === 'stale'
      ? JCE_COLORS.stale
      : tone === 'blue'
      ? JCE_COLORS.blueLight
      : tone === 'offline'
      ? JCE_COLORS.offline
      : JCE_COLORS.navy;

  return (
    <View
      style={[
        styles.card,
        dark ? styles.cardDark : styles.cardLight,
        { borderTopColor: accentColor, borderTopWidth: 3 },
      ]}
    >
      <Text style={[styles.badge, { color: accentColor }]}>{badge}</Text>
      <Text style={[styles.value, dark && styles.valueDark]}>{value}</Text>
      <Text style={[styles.subtext, dark && styles.subtextDark]} numberOfLines={1}>
        {subtext}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: '46%',
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
  },
  cardLight: {
    backgroundColor: JCE_COLORS.bgCard,
    borderColor: JCE_COLORS.borderLight,
  },
  cardDark: {
    backgroundColor: JCE_COLORS.darkCard,
    borderColor: JCE_COLORS.darkBorder,
  },
  badge: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  value: {
    fontSize: 24,
    fontWeight: '800',
    color: JCE_COLORS.textPrimary,
    marginTop: 4,
  },
  valueDark: {
    color: JCE_COLORS.darkText,
  },
  subtext: {
    fontSize: 11,
    fontWeight: '600',
    color: JCE_COLORS.textMuted,
    marginTop: 2,
  },
  subtextDark: {
    color: JCE_COLORS.darkMuted,
  },
});
