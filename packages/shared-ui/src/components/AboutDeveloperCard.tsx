import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { JCE_COLORS, JCE_RADII, JCE_SPACING } from '../theme';

interface AboutDeveloperCardProps {
  dark?: boolean;
  appLabel?: string;
}

export const AboutDeveloperCard: React.FC<AboutDeveloperCardProps> = ({
  dark = false,
  appLabel,
}) => {
  return (
    <View style={[styles.card, dark ? styles.cardDark : styles.cardLight]}>
      <View style={styles.badgeRow}>
        <View style={[styles.pill, dark ? styles.pillDark : styles.pillLight]}>
          <Text style={[styles.pillText, dark && styles.pillTextDark]}>
            ABOUT DEVELOPER
          </Text>
        </View>
        {appLabel ? (
          <Text style={[styles.appLabel, dark && styles.appLabelDark]}>
            {appLabel}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.headline, dark && styles.headlineDark]}>
        Engineered by Nilesh Makannavar.
      </Text>
      <Text style={[styles.subtitle, dark && styles.subtitleDark]}>
        Civil Engineering Student • JCE Belagavi
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: JCE_RADII.lg,
    borderWidth: 1,
    padding: JCE_SPACING.lg,
    gap: 6,
  },
  cardLight: {
    backgroundColor: JCE_COLORS.white,
    borderColor: JCE_COLORS.borderLight,
  },
  cardDark: {
    backgroundColor: JCE_COLORS.darkCard,
    borderColor: JCE_COLORS.darkBorder,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: JCE_RADII.full,
  },
  pillLight: {
    backgroundColor: JCE_COLORS.blueSubtle,
  },
  pillDark: {
    backgroundColor: 'rgba(245, 169, 0, 0.16)',
  },
  pillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: JCE_COLORS.blue,
  },
  pillTextDark: {
    color: JCE_COLORS.gold,
  },
  appLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: JCE_COLORS.textMuted,
  },
  appLabelDark: {
    color: JCE_COLORS.darkMuted,
  },
  headline: {
    fontSize: 14,
    fontWeight: '800',
    color: JCE_COLORS.textPrimary,
  },
  headlineDark: {
    color: JCE_COLORS.darkText,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: JCE_COLORS.textMuted,
  },
  subtitleDark: {
    color: JCE_COLORS.darkMuted,
  },
});
