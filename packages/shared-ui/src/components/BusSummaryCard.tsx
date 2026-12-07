import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  BusFreshnessStatus,
  BusTelemetry,
  formatRelativeTime,
} from '@jce/common-services';
import { JCE_COLORS, JCE_RADII, JCE_SPACING } from '../theme';
import { StatusChip } from './StatusChip';

interface BusSummaryCardProps {
  bus: BusTelemetry;
  status: BusFreshnessStatus;
  stopCount?: number;
  distanceLabel?: string;
  selected?: boolean;
  onPress?: () => void;
}

export const BusSummaryCard: React.FC<BusSummaryCardProps> = ({
  bus,
  status,
  stopCount,
  distanceLabel,
  selected = false,
  onPress,
}) => {
  const speedText =
    typeof bus.speed === 'number' && !Number.isNaN(bus.speed)
      ? `${Math.round(bus.speed)} km/h`
      : '0 km/h';

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[
        styles.card,
        selected && styles.cardSelected,
        status === 'live' && styles.cardLive,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.titleRow}>
          <Text style={styles.busName}>{bus.name || bus.busId}</Text>
          {typeof stopCount === 'number' ? (
            <View style={styles.stopsBadge}>
              <Text style={styles.stopsBadgeText}>{stopCount} Stops</Text>
            </View>
          ) : null}
        </View>
        <StatusChip status={status} compact />
      </View>

      <Text style={styles.routeName}>{bus.route || 'Assigned Route'}</Text>

      <View style={styles.metaRow}>
        <Text style={styles.metaItem}>Speed: {speedText}</Text>
        <Text style={styles.metaItem}>
          {distanceLabel || (bus.timestamp ? formatRelativeTime(bus.timestamp) : 'Parked')}
        </Text>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: JCE_COLORS.bgCard,
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 6,
  },
  cardSelected: {
    borderColor: JCE_COLORS.blueLight,
    borderWidth: 2,
    backgroundColor: JCE_COLORS.blueSubtle,
  },
  cardLive: {
    borderLeftWidth: 4,
    borderLeftColor: JCE_COLORS.live,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  busName: {
    fontSize: 16,
    fontWeight: '800',
    color: JCE_COLORS.textPrimary,
  },
  stopsBadge: {
    backgroundColor: JCE_COLORS.bgSubtle,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: JCE_RADII.full,
  },
  stopsBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: JCE_COLORS.textSecondary,
  },
  routeName: {
    fontSize: 14,
    fontWeight: '700',
    color: JCE_COLORS.blue,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  metaItem: {
    fontSize: 12,
    fontWeight: '600',
    color: JCE_COLORS.textMuted,
  },
});
