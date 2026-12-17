import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  BusTelemetry,
  Coordinates,
  filterBusesByQuery,
  RouteDefinition,
  sortBusesByPriority,
  SystemConfig,
} from '@jce/common-services';
import {
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  MetricCard,
} from '@jce/shared-ui';
import { CampusLiveMap } from '../components/CampusLiveMap';
import { SelectedBusPanel } from '../components/SelectedBusPanel';
import { computeFleetMetrics } from '../utils/studentAlerts';

interface LiveMapScreenProps {
  buses: BusTelemetry[];
  routesMap: Record<string, RouteDefinition>;
  systemConfig: SystemConfig;
  selectedBusId: string;
  onSelectBus: (busId: string) => void;
  studentCoords: Coordinates | null;
  locationEnabled: boolean;
  locationDenied: boolean;
  onRequestLocation: () => Promise<Coordinates | null>;
  onDisableLocation: () => void;
  nowMs: number;
  errorMessage: string | null;
  onRetry: () => void;
}

export const LiveMapScreen: React.FC<LiveMapScreenProps> = ({
  buses,
  routesMap,
  systemConfig,
  selectedBusId,
  onSelectBus,
  studentCoords,
  locationEnabled,
  locationDenied,
  onRequestLocation,
  onDisableLocation,
  nowMs,
  errorMessage,
  onRetry,
}) => {
  const [search, setSearch] = useState('');
  const [isFullScreen, setIsFullScreen] = useState(false);

  const metrics = computeFleetMetrics(
    buses,
    nowMs,
    systemConfig.liveThresholdMs,
    systemConfig.staleThresholdMs
  );

  const filtered = sortBusesByPriority(
    filterBusesByQuery(buses, search, routesMap),
    nowMs,
    systemConfig.liveThresholdMs,
    systemConfig.staleThresholdMs
  );

  const selectedBus =
    buses.find((b) => b.busId === selectedBusId) || filtered[0] || buses[0];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {systemConfig.announcement ? (
        <ErrorBanner message={systemConfig.announcement} tone="warning" />
      ) : null}

      {errorMessage ? (
        <ErrorBanner message={errorMessage} tone="error" onRetry={onRetry} />
      ) : null}

      {!isFullScreen ? (
        <View style={styles.metricsGrid}>
          <MetricCard
            badge="FLEET"
            value={metrics.total}
            subtext="Total Buses"
            tone="navy"
          />
          <MetricCard
            badge="LIVE"
            value={metrics.live}
            subtext="On Route"
            tone="live"
          />
          <MetricCard
            badge="DELAYED"
            value={metrics.stale}
            subtext="Signal Stale"
            tone="stale"
          />
          <MetricCard
            badge="OFFLINE"
            value={metrics.offline}
            subtext="Parked / Off-Duty"
            tone="offline"
          />
        </View>
      ) : null}

      {!isFullScreen ? (
        <View style={styles.searchBar}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search bus, route or stop..."
            placeholderTextColor={JCE_COLORS.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity onPress={() => setSearch('')} style={styles.clearBtn}>
              <Text style={styles.clearText}>Clear</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {search.trim().length > 0 && filtered.length > 0 && !isFullScreen ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickMatchesRow}
        >
          {filtered.map((b) => (
            <TouchableOpacity
              key={b.busId}
              onPress={() => onSelectBus(b.busId)}
              style={[
                styles.quickChip,
                b.busId === selectedBusId && styles.quickChipActive,
              ]}
            >
              <Text
                style={[
                  styles.quickChipText,
                  b.busId === selectedBusId && styles.quickChipTextActive,
                ]}
              >
                {b.name || b.busId} • {b.route}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}

      <CampusLiveMap
        buses={buses}
        selectedBusId={selectedBus?.busId || selectedBusId}
        selectedRoute={routesMap[selectedBus?.busId || selectedBusId]}
        studentCoords={studentCoords}
        locationEnabled={locationEnabled}
        nowMs={nowMs}
        liveThresholdMs={systemConfig.liveThresholdMs}
        staleThresholdMs={systemConfig.staleThresholdMs}
        isFullScreen={isFullScreen}
        onToggleFullScreen={() => setIsFullScreen((v) => !v)}
        onSelectBus={onSelectBus}
        onRequestStudentLocation={onRequestLocation}
        onDisableStudentLocation={onDisableLocation}
      />

      {selectedBus ? (
        <SelectedBusPanel
          bus={selectedBus}
          route={routesMap[selectedBus.busId]}
          studentCoords={studentCoords}
          locationDenied={locationDenied}
          nowMs={nowMs}
          liveThresholdMs={systemConfig.liveThresholdMs}
          staleThresholdMs={systemConfig.staleThresholdMs}
        />
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
  },
  content: {
    padding: JCE_SPACING.lg,
    gap: 12,
    paddingBottom: 28,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    fontSize: 14,
    color: JCE_COLORS.textPrimary,
  },
  clearBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  clearText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.blue,
  },
  quickMatchesRow: {
    gap: 8,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: JCE_RADII.full,
    backgroundColor: JCE_COLORS.white,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
  },
  quickChipActive: {
    backgroundColor: JCE_COLORS.navy,
    borderColor: JCE_COLORS.navy,
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.textSecondary,
  },
  quickChipTextActive: {
    color: JCE_COLORS.gold,
  },
});
