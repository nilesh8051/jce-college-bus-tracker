import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  buildAllBusRoutesMap,
  BusTelemetry,
  getCalculatedBusStatus,
  RouteDefinition,
  SystemConfig,
} from '@jce/common-services';
import { JCE_COLORS, JCE_RADII, JCE_SPACING, StatusChip } from '@jce/shared-ui';

interface RoutesDirectoryScreenProps {
  buses: BusTelemetry[];
  routesMap: Record<string, RouteDefinition>;
  systemConfig: SystemConfig;
  nowMs: number;
  onSelectBusAndOpenMap: (busId: string) => void;
}

export const RoutesDirectoryScreen: React.FC<RoutesDirectoryScreenProps> = ({
  buses,
  routesMap,
  systemConfig,
  nowMs,
  onSelectBusAndOpenMap,
}) => {
  const busMap: Record<string, BusTelemetry> = {};
  buses.forEach((b) => {
    busMap[b.busId] = b;
  });
  const allRoutesMap = buildAllBusRoutesMap(busMap, routesMap);
  const sortedRoutes = Object.values(allRoutesMap).sort((a, b) =>
    a.busId.localeCompare(b.busId, undefined, { numeric: true })
  );

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
    >
      <Text style={styles.heading}>OFFICIAL JCE CAMPUS ROUTES</Text>
      <Text style={styles.subheading}>
        All {sortedRoutes.length} routes terminating at Jain College of Engineering
      </Text>

      {sortedRoutes.map((route) => {
        const bus = buses.find((b) => b.busId === route.busId);
        const status = getCalculatedBusStatus(
          bus,
          nowMs,
          systemConfig.liveThresholdMs,
          systemConfig.staleThresholdMs
        );

        return (
          <View key={route.busId} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.left}>
                <Text style={styles.busBadge}>
                  {route.busId.replace('_', ' ')}
                </Text>
                <Text style={styles.routeName}>{route.routeName}</Text>
              </View>
              <StatusChip status={status} compact />
            </View>

            <View style={styles.flowWrap}>
              {route.stops.map((stop, idx) => (
                <View key={`${route.busId}-${stop.order}`} style={styles.stopChip}>
                  <Text style={styles.stopText}>
                    {stop.order}. {stop.name}
                    {idx < route.stops.length - 1 ? '  ➔' : ''}
                  </Text>
                </View>
              ))}
            </View>

            <TouchableOpacity
              onPress={() => onSelectBusAndOpenMap(route.busId)}
              style={styles.trackBtn}
            >
              <Text style={styles.trackBtnText}>
                Track {route.busId.replace('_', ' ')} on Map
              </Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
  },
  content: {
    padding: JCE_SPACING.lg,
    gap: 12,
    paddingBottom: 28,
  },
  heading: {
    fontSize: 17,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  subheading: {
    fontSize: 12,
    fontWeight: '600',
    color: JCE_COLORS.textMuted,
    marginBottom: 4,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 10,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  busBadge: {
    backgroundColor: JCE_COLORS.navy,
    color: JCE_COLORS.gold,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: JCE_RADII.sm,
  },
  routeName: {
    fontSize: 15,
    fontWeight: '800',
    color: JCE_COLORS.textPrimary,
    flex: 1,
  },
  flowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    backgroundColor: JCE_COLORS.bgPage,
    padding: 8,
    borderRadius: JCE_RADII.md,
  },
  stopChip: {
    paddingVertical: 2,
  },
  stopText: {
    fontSize: 12,
    fontWeight: '600',
    color: JCE_COLORS.textSecondary,
  },
  trackBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: JCE_RADII.md,
    backgroundColor: JCE_COLORS.blueSubtle,
  },
  trackBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.blue,
  },
});
