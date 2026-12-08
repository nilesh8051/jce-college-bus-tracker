import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MapLibreGL from '@maplibre/maplibre-react-native';
import {
  BusFreshnessStatus,
  BusTelemetry,
  calculateDistanceMeters,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  formatDistance,
  formatRelativeTime,
  getCalculatedBusStatus,
  isValidCoordinate,
  JCE_CAMPUS_COORDS,
  SystemConfig,
} from '@jce/common-services';
import {
  JCE_ASSETS,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  StatusChip,
  useSmoothAnimatedBuses,
} from '@jce/shared-ui';

const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

interface DriverFleetMapScreenProps {
  ownBusId: string | null;
  buses: BusTelemetry[];
  systemConfig: SystemConfig;
  nowMs: number;
}

export const DriverFleetMapScreen: React.FC<DriverFleetMapScreenProps> = ({
  ownBusId,
  buses,
  systemConfig,
  nowMs,
}) => {
  const cameraRef = useRef<MapLibreGL.CameraRef>(null);
  const [selectedId, setSelectedId] = useState(ownBusId || buses[0]?.busId || 'BUS_01');
  const animatedBuses = useSmoothAnimatedBuses(buses, 2850);

  const ownBus = buses.find((b) => b.busId === ownBusId);
  const selectedBus = buses.find((b) => b.busId === selectedId) || ownBus || buses[0];

  const getPinColor = (status: BusFreshnessStatus) => {
    if (status === 'live') return JCE_COLORS.live;
    if (status === 'stale') return JCE_COLORS.stale;
    return JCE_COLORS.offline;
  };

  const focusBus = (bus: BusTelemetry) => {
    setSelectedId(bus.busId);
    if (isValidCoordinate(bus.latitude, bus.longitude)) {
      cameraRef.current?.setCamera({
        centerCoordinate: [bus.longitude as number, bus.latitude as number],
        zoomLevel: 15,
        animationDuration: 600,
      });
    }
  };

  const focusCampus = () => {
    cameraRef.current?.setCamera({
      centerCoordinate: DEFAULT_MAP_CENTER,
      zoomLevel: DEFAULT_MAP_ZOOM,
      animationDuration: 600,
    });
  };

  const fleetGeoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: animatedBuses.map((item) => {
        const st = getCalculatedBusStatus(
          item.bus,
          nowMs,
          systemConfig.liveThresholdMs,
          systemConfig.staleThresholdMs
        );
        const isOwn = item.bus.busId === ownBusId;
        const isSelected = item.bus.busId === selectedId;
        return {
          type: 'Feature',
          id: item.bus.busId,
          geometry: {
            type: 'Point',
            coordinates: [item.longitude, item.latitude],
          },
          properties: {
            busId: item.bus.busId,
            label: isOwn
              ? `${item.bus.busId.replace('_', ' ')} (YOU)`
              : item.bus.busId.replace('_', ' '),
            status: st,
            color: isOwn ? JCE_COLORS.gold : getPinColor(st),
            isSelected: isSelected ? 1 : 0,
          },
        };
      }),
    }),
    [animatedBuses, nowMs, systemConfig.liveThresholdMs, systemConfig.staleThresholdMs, selectedId, ownBusId]
  );

  const distanceFromOwnM =
    ownBus &&
    selectedBus &&
    selectedBus.busId !== ownBus.busId &&
    isValidCoordinate(ownBus.latitude, ownBus.longitude) &&
    isValidCoordinate(selectedBus.latitude, selectedBus.longitude)
      ? calculateDistanceMeters(
          {
            latitude: ownBus.latitude as number,
            longitude: ownBus.longitude as number,
          },
          {
            latitude: selectedBus.latitude as number,
            longitude: selectedBus.longitude as number,
          }
        )
      : null;

  const liveCount = buses.filter(
    (b) =>
      getCalculatedBusStatus(
        b,
        nowMs,
        systemConfig.liveThresholdMs,
        systemConfig.staleThresholdMs
      ) === 'live'
  ).length;

  return (
    <View style={styles.root}>
      {/* Live Fleet Summary Strip */}
      <View style={styles.topStrip}>
        <Text style={styles.stripTitle}>
          LIVE FLEET RADAR • {liveCount}/{buses.length} ACTIVE
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {buses.map((b) => {
            const active = b.busId === selectedId;
            const isOwn = b.busId === ownBusId;
            return (
              <TouchableOpacity
                key={b.busId}
                onPress={() => focusBus(b)}
                style={[styles.busChip, active && styles.busChipActive]}
              >
                <Text
                  style={[
                    styles.busChipText,
                    active && styles.busChipTextActive,
                  ]}
                >
                  {b.busId.replace('_', ' ')}
                  {isOwn ? ' ★' : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.mapWrap}>
        <MapLibreGL.MapView
          style={styles.map}
          mapStyle={OPENFREEMAP_LIBERTY_STYLE}
          logoEnabled={false}
          attributionEnabled={true}
          preferredFramesPerSecond={60}
        >
          <MapLibreGL.Images images={{ 'jce-bus-marker': JCE_ASSETS.busMarker }} />

          <MapLibreGL.Camera
            ref={cameraRef}
            defaultSettings={{
              centerCoordinate: DEFAULT_MAP_CENTER,
              zoomLevel: DEFAULT_MAP_ZOOM,
            }}
          />

          <MapLibreGL.PointAnnotation
            id="driver-campus-hub"
            coordinate={[JCE_CAMPUS_COORDS.longitude, JCE_CAMPUS_COORDS.latitude]}
          >
            <View style={styles.campusBadge}>
              <Text style={styles.campusText}>JCE CAMPUS</Text>
            </View>
          </MapLibreGL.PointAnnotation>

          <MapLibreGL.ShapeSource
            id="driver-fleet-buses-source"
            shape={fleetGeoJson}
            onPress={(event) => {
              const tappedId = event.features?.[0]?.properties?.busId;
              if (typeof tappedId === 'string') {
                const match = buses.find((b) => b.busId === tappedId);
                if (match) focusBus(match);
              }
            }}
          >
            <MapLibreGL.CircleLayer
              id="driver-fleet-halo"
              style={{
                circleRadius: ['case', ['==', ['get', 'isSelected'], 1], 26, 20],
                circleColor: ['get', 'color'],
                circleOpacity: ['case', ['==', ['get', 'status'], 'live'], 0.3, 0.14],
                circleStrokeWidth: ['case', ['==', ['get', 'isSelected'], 1], 2.5, 1.5],
                circleStrokeColor: ['get', 'color'],
                circlePitchAlignment: 'viewport',
              }}
            />
            <MapLibreGL.SymbolLayer
              id="driver-fleet-bus-icon"
              style={{
                iconImage: 'jce-bus-marker',
                iconSize: ['case', ['==', ['get', 'isSelected'], 1], 0.34, 0.27],
                iconRotationAlignment: 'viewport',
                iconPitchAlignment: 'viewport',
                iconAllowOverlap: true,
                iconIgnorePlacement: true,
              }}
            />
            <MapLibreGL.SymbolLayer
              id="driver-fleet-label"
              style={{
                textField: ['get', 'label'],
                textFont: ['Noto Sans Bold'],
                textSize: 11,
                textOffset: [0, 2.0],
                textColor: JCE_COLORS.textPrimary,
                textHaloColor: JCE_COLORS.white,
                textHaloWidth: 2,
                textAllowOverlap: true,
                textIgnorePlacement: true,
              }}
            />
          </MapLibreGL.ShapeSource>
        </MapLibreGL.MapView>

        <View style={styles.floatingControls}>
          {ownBus && isValidCoordinate(ownBus.latitude, ownBus.longitude) ? (
            <TouchableOpacity
              onPress={() => focusBus(ownBus)}
              style={styles.myBusBtn}
            >
              <Text style={styles.myBusBtnText}>My Bus</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={focusCampus} style={styles.campusBtn}>
            <Text style={styles.campusBtnText}>Campus</Text>
          </TouchableOpacity>
        </View>
      </View>

      {selectedBus ? (
        <View style={styles.inspector}>
          <View style={styles.inspectorTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.busName}>
                {selectedBus.name || selectedBus.busId}
                {selectedBus.busId === ownBusId ? ' (Your Bus)' : ''} •{' '}
                {selectedBus.route || 'Assigned Route'}
              </Text>
              <Text style={styles.driverLine}>
                Driver: {selectedBus.driverName || selectedBus.driverEmail || 'Assigned Driver'}
                {distanceFromOwnM !== null
                  ? ` • ${formatDistance(distanceFromOwnM)} away`
                  : ''}
              </Text>
            </View>
            <StatusChip
              status={getCalculatedBusStatus(
                selectedBus,
                nowMs,
                systemConfig.liveThresholdMs,
                systemConfig.staleThresholdMs
              )}
              compact
            />
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaItem}>
              Speed: {selectedBus.speed ?? 0} km/h
            </Text>
            <Text style={styles.metaItem}>
              Accuracy: {selectedBus.accuracy ? `±${selectedBus.accuracy}m` : '--'}
            </Text>
            <Text style={styles.metaItem}>
              Updated:{' '}
              {selectedBus.timestamp
                ? formatRelativeTime(selectedBus.timestamp, nowMs)
                : 'Never'}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.darkBg,
  },
  topStrip: {
    backgroundColor: JCE_COLORS.darkCard,
    paddingHorizontal: JCE_SPACING.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: JCE_COLORS.darkBorder,
    gap: 6,
  },
  stripTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.goldBright,
    letterSpacing: 0.7,
  },
  chipsRow: {
    gap: 6,
  },
  busChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: JCE_RADII.full,
    backgroundColor: JCE_COLORS.darkElevated,
    borderWidth: 1,
    borderColor: JCE_COLORS.darkBorder,
  },
  busChipActive: {
    backgroundColor: JCE_COLORS.gold,
    borderColor: JCE_COLORS.gold,
  },
  busChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: JCE_COLORS.darkText,
  },
  busChipTextActive: {
    color: JCE_COLORS.navy,
  },
  mapWrap: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  floatingControls: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    flexDirection: 'row',
    gap: 8,
  },
  myBusBtn: {
    backgroundColor: JCE_COLORS.gold,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
  },
  myBusBtnText: {
    color: JCE_COLORS.navy,
    fontSize: 12,
    fontWeight: '800',
  },
  campusBtn: {
    backgroundColor: JCE_COLORS.navy,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    borderWidth: 1,
    borderColor: JCE_COLORS.gold,
  },
  campusBtnText: {
    color: JCE_COLORS.gold,
    fontSize: 12,
    fontWeight: '800',
  },
  campusBadge: {
    backgroundColor: JCE_COLORS.navy,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: JCE_RADII.sm,
    borderWidth: 1.5,
    borderColor: JCE_COLORS.gold,
  },
  campusText: {
    color: JCE_COLORS.gold,
    fontSize: 10,
    fontWeight: '800',
  },
  inspector: {
    backgroundColor: JCE_COLORS.darkCard,
    padding: JCE_SPACING.md,
    borderTopWidth: 1,
    borderTopColor: JCE_COLORS.darkBorder,
    gap: 6,
  },
  inspectorTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  busName: {
    fontSize: 14,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  driverLine: {
    fontSize: 12,
    color: JCE_COLORS.darkMuted,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metaItem: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.darkText,
  },
});
