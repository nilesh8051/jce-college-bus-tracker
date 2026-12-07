import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MapLibreGL from '@maplibre/maplibre-react-native';
import {
  BusTelemetry,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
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

interface FleetMapScreenProps {
  buses: BusTelemetry[];
  systemConfig: SystemConfig;
  nowMs: number;
}

export const FleetMapScreen: React.FC<FleetMapScreenProps> = ({
  buses,
  systemConfig,
  nowMs,
}) => {
  const cameraRef = useRef<MapLibreGL.CameraRef>(null);
  const [selectedId, setSelectedId] = useState(buses[0]?.busId || 'BUS_01');
  const animatedBuses = useSmoothAnimatedBuses(buses, 2850);
  const selectedBus = buses.find((b) => b.busId === selectedId) || buses[0];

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

  const resetCampus = () => {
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
        const color =
          st === 'live'
            ? JCE_COLORS.live
            : st === 'stale'
            ? JCE_COLORS.stale
            : JCE_COLORS.offline;
        return {
          type: 'Feature',
          id: item.bus.busId,
          geometry: {
            type: 'Point',
            coordinates: [item.longitude, item.latitude],
          },
          properties: {
            busId: item.bus.busId,
            label: item.bus.busId.replace('_', ' '),
            status: st,
            color,
            isSelected: item.bus.busId === selectedId ? 1 : 0,
            heading: item.heading,
          },
        };
      }),
    }),
    [animatedBuses, nowMs, systemConfig.liveThresholdMs, systemConfig.staleThresholdMs, selectedId]
  );

  return (
    <View style={styles.root}>
      <View style={styles.mapWrap}>
        <MapLibreGL.MapView
          style={styles.map}
          mapStyle={OPENFREEMAP_LIBERTY_STYLE}
          logoEnabled={false}
          attributionEnabled={true}
          preferredFramesPerSecond={60}
        >
          <MapLibreGL.Images images={{ 'jce-bus-arrow': JCE_ASSETS.busArrow }} />

          <MapLibreGL.Camera
            ref={cameraRef}
            defaultSettings={{
              centerCoordinate: DEFAULT_MAP_CENTER,
              zoomLevel: DEFAULT_MAP_ZOOM,
            }}
          />

          <MapLibreGL.PointAnnotation
            id="admin-campus-hub"
            coordinate={[JCE_CAMPUS_COORDS.longitude, JCE_CAMPUS_COORDS.latitude]}
          >
            <View style={styles.campusBadge}>
              <Text style={styles.campusText}>JCE CAMPUS</Text>
            </View>
          </MapLibreGL.PointAnnotation>

          <MapLibreGL.ShapeSource
            id="admin-fleet-buses-source"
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
              id="admin-fleet-halo"
              style={{
                circleRadius: ['case', ['==', ['get', 'isSelected'], 1], 24, 17],
                circleColor: ['get', 'color'],
                circleOpacity: ['case', ['==', ['get', 'status'], 'live'], 0.26, 0.12],
                circleStrokeWidth: ['case', ['==', ['get', 'isSelected'], 1], 2.5, 1.5],
                circleStrokeColor: ['get', 'color'],
                circlePitchAlignment: 'map',
              }}
            />
            <MapLibreGL.SymbolLayer
              id="admin-fleet-arrow"
              style={{
                iconImage: 'jce-bus-arrow',
                iconSize: ['case', ['==', ['get', 'isSelected'], 1], 0.44, 0.35],
                iconRotate: ['get', 'heading'],
                iconRotationAlignment: 'map',
                iconPitchAlignment: 'map',
                iconAllowOverlap: true,
                iconIgnorePlacement: true,
              }}
            />
            <MapLibreGL.SymbolLayer
              id="admin-fleet-label"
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

        <TouchableOpacity onPress={resetCampus} style={styles.campusBtn}>
          <Text style={styles.campusBtnText}>Campus Center</Text>
        </TouchableOpacity>
      </View>

      {selectedBus ? (
        <View style={styles.inspector}>
          <View style={styles.inspectorTop}>
            <View>
              <Text style={styles.busName}>
                {selectedBus.name || selectedBus.busId} • {selectedBus.route}
              </Text>
              <Text style={styles.driverLine}>
                Driver: {selectedBus.driverName || selectedBus.driverEmail || 'Unassigned'} • Plate:{' '}
                {selectedBus.vehicleNumber || '--'}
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
    backgroundColor: JCE_COLORS.bgPage,
  },
  mapWrap: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  campusBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: JCE_COLORS.navy,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    borderWidth: 1,
    borderColor: JCE_COLORS.gold,
  },
  campusBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.white,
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
  marker: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: JCE_RADII.sm,
    borderWidth: 2,
  },
  markerText: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  inspector: {
    backgroundColor: JCE_COLORS.white,
    padding: JCE_SPACING.lg,
    borderTopWidth: 1,
    borderTopColor: JCE_COLORS.borderLight,
    gap: 8,
  },
  inspectorTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  busName: {
    fontSize: 15,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  driverLine: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metaItem: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.textSecondary,
  },
});
