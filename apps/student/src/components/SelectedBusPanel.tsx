import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  BusTelemetry,
  calculateDistanceMeters,
  Coordinates,
  formatDistance,
  formatRelativeTime,
  getCalculatedBusStatus,
  isValidCoordinate,
  RouteDefinition,
} from '@jce/common-services';
import { JCE_COLORS, JCE_RADII, JCE_SPACING, StatusChip } from '@jce/shared-ui';

interface SelectedBusPanelProps {
  bus: BusTelemetry;
  route?: RouteDefinition;
  studentCoords: Coordinates | null;
  locationDenied: boolean;
  nowMs: number;
  liveThresholdMs?: number;
  staleThresholdMs?: number;
}

export const SelectedBusPanel: React.FC<SelectedBusPanelProps> = ({
  bus,
  route,
  studentCoords,
  locationDenied,
  nowMs,
  liveThresholdMs,
  staleThresholdMs,
}) => {
  const [stopsExpanded, setStopsExpanded] = useState(false);

  const status = getCalculatedBusStatus(
    bus,
    nowMs,
    liveThresholdMs,
    staleThresholdMs
  );

  const speedText =
    typeof bus.speed === 'number' && !Number.isNaN(bus.speed)
      ? `${Math.round(bus.speed)} km/h`
      : '0 km/h';

  let distanceText = 'Locating...';
  if (locationDenied) {
    distanceText = 'GPS Denied';
  } else if (!studentCoords) {
    distanceText = 'Enable GPS';
  } else if (!isValidCoordinate(bus.latitude, bus.longitude)) {
    distanceText = 'Bus Unavailable';
  } else {
    const meters = calculateDistanceMeters(studentCoords, {
      latitude: bus.latitude as number,
      longitude: bus.longitude as number,
    });
    distanceText = formatDistance(meters);
  }

  const stops = route?.stops || [];

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <Text style={styles.busName}>{bus.name || bus.busId}</Text>
          <Text style={styles.routeName}>{bus.route || route?.routeName || 'Assigned Route'}</Text>
        </View>
        <StatusChip status={status} />
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metricBox}>
          <Text style={styles.metricVal}>{speedText}</Text>
          <Text style={styles.metricLabel}>SPEED</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={[styles.metricVal, styles.goldVal]}>{distanceText}</Text>
          <Text style={styles.metricLabel}>DISTANCE TO YOU</Text>
        </View>
      </View>

      {stops.length > 0 ? (
        <View style={styles.stopsContainer}>
          <TouchableOpacity
            style={styles.stopsToggle}
            onPress={() => setStopsExpanded((v) => !v)}
          >
            <Text style={styles.stopsTitle}>
              ROUTE STOPS ({stops.length} PICKUP POINTS)
            </Text>
            <Text style={styles.stopsArrow}>{stopsExpanded ? '▲' : '▼'}</Text>
          </TouchableOpacity>

          {stopsExpanded ? (
            <View style={styles.stopsList}>
              {stops.map((stop, index) => {
                const isFirst = index === 0;
                const isLast = index === stops.length - 1;
                return (
                  <View key={`${bus.busId}-${stop.order}`} style={styles.stopRow}>
                    <View
                      style={[
                        styles.stopDot,
                        isFirst && styles.dotStart,
                        isLast && styles.dotDest,
                      ]}
                    />
                    <Text style={styles.stopOrder}>{stop.order}.</Text>
                    <Text
                      style={[styles.stopName, isLast && styles.stopNameDest]}
                    >
                      {stop.name}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.metaRow}>
        <Text style={styles.metaText}>
          Driver:{' '}
          <Text style={styles.metaStrong}>
            {bus.driverName || bus.driverEmail || 'Assigned Driver'}
          </Text>
        </Text>
        <Text style={styles.metaText}>
          Updated:{' '}
          <Text style={styles.metaStrong}>
            {bus.timestamp && isValidCoordinate(bus.latitude, bus.longitude)
              ? formatRelativeTime(bus.timestamp, nowMs)
              : '--'}
          </Text>
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  titleBlock: {
    flex: 1,
  },
  busName: {
    fontSize: 19,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  routeName: {
    fontSize: 14,
    fontWeight: '700',
    color: JCE_COLORS.blue,
    marginTop: 2,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricBox: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
    borderRadius: JCE_RADII.md,
    padding: JCE_SPACING.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
  },
  metricVal: {
    fontSize: 18,
    fontWeight: '800',
    color: JCE_COLORS.textPrimary,
  },
  goldVal: {
    color: JCE_COLORS.goldDark,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.textMuted,
    marginTop: 4,
    letterSpacing: 0.6,
  },
  stopsContainer: {
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    backgroundColor: JCE_COLORS.bgPage,
    overflow: 'hidden',
  },
  stopsToggle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  stopsTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  stopsArrow: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
  },
  stopsList: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 7,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stopDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: JCE_COLORS.blueLight,
  },
  dotStart: {
    backgroundColor: JCE_COLORS.live,
  },
  dotDest: {
    backgroundColor: JCE_COLORS.gold,
  },
  stopOrder: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.textMuted,
    width: 24,
  },
  stopName: {
    fontSize: 13,
    fontWeight: '600',
    color: JCE_COLORS.textPrimary,
    flex: 1,
  },
  stopNameDest: {
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: JCE_COLORS.borderLight,
    paddingTop: 10,
  },
  metaText: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
  },
  metaStrong: {
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
  },
});
