import React, { useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  BusTelemetry,
  calculateDistanceMeters,
  Coordinates,
  filterBusesByQuery,
  formatDistance,
  getCalculatedBusStatus,
  isValidCoordinate,
  RouteDefinition,
  sortBusesByPriority,
  SystemConfig,
} from '@jce/common-services';
import {
  BusSummaryCard,
  EmptyState,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
} from '@jce/shared-ui';

interface BusesDirectoryScreenProps {
  buses: BusTelemetry[];
  routesMap: Record<string, RouteDefinition>;
  systemConfig: SystemConfig;
  selectedBusId: string;
  studentCoords: Coordinates | null;
  nowMs: number;
  onSelectBusAndOpenMap: (busId: string) => void;
}

export const BusesDirectoryScreen: React.FC<BusesDirectoryScreenProps> = ({
  buses,
  routesMap,
  systemConfig,
  selectedBusId,
  studentCoords,
  nowMs,
  onSelectBusAndOpenMap,
}) => {
  const [query, setQuery] = useState('');

  const filtered = sortBusesByPriority(
    filterBusesByQuery(buses, query, routesMap),
    nowMs,
    systemConfig.liveThresholdMs,
    systemConfig.staleThresholdMs
  );

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>CAMPUS BUSES ({buses.length})</Text>
        <Text style={styles.sub}>Sorted by live status • Tap any bus to track</Text>
        <TextInput
          style={styles.search}
          placeholder="Filter by bus, route, or pickup stop..."
          placeholderTextColor={JCE_COLORS.textMuted}
          value={query}
          onChangeText={setQuery}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.busId}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            title="No matching buses"
            subtitle={`No routes or stops match "${query}".`}
          />
        }
        renderItem={({ item }) => {
          const status = getCalculatedBusStatus(
            item,
            nowMs,
            systemConfig.liveThresholdMs,
            systemConfig.staleThresholdMs
          );
          const stopCount = routesMap[item.busId]?.stops?.length;
          let distLabel: string | undefined;
          if (
            studentCoords &&
            isValidCoordinate(item.latitude, item.longitude)
          ) {
            const m = calculateDistanceMeters(studentCoords, {
              latitude: item.latitude as number,
              longitude: item.longitude as number,
            });
            distLabel = formatDistance(m);
          }

          return (
            <BusSummaryCard
              bus={item}
              status={status}
              stopCount={stopCount}
              distanceLabel={distLabel}
              selected={item.busId === selectedBusId}
              onPress={() => onSelectBusAndOpenMap(item.busId)}
            />
          );
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
  },
  header: {
    padding: JCE_SPACING.lg,
    paddingBottom: JCE_SPACING.sm,
    gap: 6,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  sub: {
    fontSize: 12,
    fontWeight: '600',
    color: JCE_COLORS.textMuted,
  },
  search: {
    marginTop: 6,
    minHeight: 44,
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    paddingHorizontal: 12,
    fontSize: 14,
    color: JCE_COLORS.textPrimary,
  },
  listContent: {
    padding: JCE_SPACING.lg,
    paddingTop: JCE_SPACING.sm,
    gap: 10,
    paddingBottom: 28,
  },
});
