import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MapLibreGL from '@maplibre/maplibre-react-native';
import {
  BusFreshnessStatus,
  BusTelemetry,
  Coordinates,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  getCalculatedBusStatus,
  isValidCoordinate,
  JCE_CAMPUS_COORDS,
  RouteDefinition,
} from '@jce/common-services';
import {
  JCE_ASSETS,
  JCE_COLORS,
  JCE_RADII,
  useSmoothAnimatedBuses,
} from '@jce/shared-ui';

// Zero-cost open-source vector map style (OpenFreeMap / OpenStreetMap data, no API key)
const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

interface CampusLiveMapProps {
  buses: BusTelemetry[];
  selectedBusId: string;
  selectedRoute?: RouteDefinition;
  studentCoords: Coordinates | null;
  locationEnabled: boolean;
  nowMs: number;
  liveThresholdMs?: number;
  staleThresholdMs?: number;
  isFullScreen: boolean;
  onToggleFullScreen: () => void;
  onSelectBus: (busId: string) => void;
  onRequestStudentLocation: () => Promise<Coordinates | null>;
  onDisableStudentLocation: () => void;
}

export const CampusLiveMap: React.FC<CampusLiveMapProps> = ({
  buses,
  selectedBusId,
  selectedRoute,
  studentCoords,
  locationEnabled,
  nowMs,
  liveThresholdMs,
  staleThresholdMs,
  isFullScreen,
  onToggleFullScreen,
  onSelectBus,
  onRequestStudentLocation,
  onDisableStudentLocation,
}) => {
  const cameraRef = useRef<MapLibreGL.CameraRef>(null);
  const [mapError, setMapError] = useState(false);
  const [followBus, setFollowBus] = useState(true);

  const animatedBuses = useSmoothAnimatedBuses(buses, 2850);
  const selectedBus = buses.find((b) => b.busId === selectedBusId);

  // Enable follow mode when user selects a different bus
  useEffect(() => {
    setFollowBus(true);
    if (
      selectedBus &&
      isValidCoordinate(selectedBus.latitude, selectedBus.longitude)
    ) {
      cameraRef.current?.setCamera({
        centerCoordinate: [
          selectedBus.longitude as number,
          selectedBus.latitude as number,
        ],
        zoomLevel: 15.5,
        animationDuration: 700,
      });
    }
  }, [selectedBusId]);

  // Smoothly track selected bus when Follow Bus is active (glides at native 60fps)
  useEffect(() => {
    if (!followBus || !selectedBus) return;
    if (!isValidCoordinate(selectedBus.latitude, selectedBus.longitude)) return;

    cameraRef.current?.setCamera({
      centerCoordinate: [
        selectedBus.longitude as number,
        selectedBus.latitude as number,
      ],
      animationDuration: 2800,
    });
  }, [
    followBus,
    selectedBus?.latitude,
    selectedBus?.longitude,
    selectedBus?.timestamp,
  ]);

  const focusSelectedBus = () => {
    setFollowBus(true);
    if (
      selectedBus &&
      isValidCoordinate(selectedBus.latitude, selectedBus.longitude)
    ) {
      cameraRef.current?.setCamera({
        centerCoordinate: [
          selectedBus.longitude as number,
          selectedBus.latitude as number,
        ],
        zoomLevel: 15.5,
        animationDuration: 600,
      });
    }
  };

  const focusCampus = () => {
    setFollowBus(false);
    cameraRef.current?.setCamera({
      centerCoordinate: DEFAULT_MAP_CENTER,
      zoomLevel: DEFAULT_MAP_ZOOM,
      animationDuration: 700,
    });
  };

  const focusStudent = async () => {
    if (locationEnabled && studentCoords) {
      setFollowBus(false);
      cameraRef.current?.setCamera({
        centerCoordinate: [studentCoords.longitude, studentCoords.latitude],
        zoomLevel: 15.5,
        animationDuration: 700,
      });
      return;
    }
    setFollowBus(false);
    const loc = await onRequestStudentLocation();
    if (loc) {
      cameraRef.current?.setCamera({
        centerCoordinate: [loc.longitude, loc.latitude],
        zoomLevel: 15.5,
        animationDuration: 700,
      });
    }
  };

  const getPinColor = (status: BusFreshnessStatus) => {
    if (status === 'live') return JCE_COLORS.live;
    if (status === 'stale') return JCE_COLORS.stale;
    return JCE_COLORS.offline;
  };

  const verifiedStops =
    selectedRoute?.stops.filter(
      (s) =>
        s.coordinatesStatus === 'verified' &&
        isValidCoordinate(s.latitude, s.longitude) &&
        !(
          Math.abs((s.latitude as number) - JCE_CAMPUS_COORDS.latitude) < 0.0001 &&
          Math.abs((s.longitude as number) - JCE_CAMPUS_COORDS.longitude) < 0.0001
        )
    ) || [];

  const busesGeoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: animatedBuses.map((item) => {
        const status = getCalculatedBusStatus(
          item.bus,
          nowMs,
          liveThresholdMs,
          staleThresholdMs
        );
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
            status,
            color: getPinColor(status),
            isSelected: item.bus.busId === selectedBusId ? 1 : 0,
            heading: item.heading,
          },
        };
      }),
    }),
    [animatedBuses, nowMs, liveThresholdMs, staleThresholdMs, selectedBusId]
  );

  return (
    <View style={[styles.shell, isFullScreen && styles.shellFullScreen]}>
      <MapLibreGL.MapView
        style={styles.map}
        mapStyle={OPENFREEMAP_LIBERTY_STYLE}
        logoEnabled={false}
        attributionEnabled={true}
        compassEnabled
        compassViewPosition={3}
        compassViewMargins={{ x: 12, y: 64 }}
        preferredFramesPerSecond={60}
        onDidFailLoadingMap={() => setMapError(true)}
        onRegionWillChange={(feature) => {
          if (feature.properties?.isUserInteraction) {
            setFollowBus(false);
          }
        }}
      >
        <MapLibreGL.Images
          images={{
            'bus-top-live': JCE_ASSETS.busTopLive,
            'bus-top-stale': JCE_ASSETS.busTopStale,
            'bus-top-offline': JCE_ASSETS.busTopOffline,
          }}
        />

        <MapLibreGL.Camera
          ref={cameraRef}
          defaultSettings={{
            centerCoordinate: DEFAULT_MAP_CENTER,
            zoomLevel: DEFAULT_MAP_ZOOM,
          }}
        />

        {/* JCE Campus Main Transit Hub */}
        <MapLibreGL.PointAnnotation
          id="jce-campus-hub"
          coordinate={[JCE_CAMPUS_COORDS.longitude, JCE_CAMPUS_COORDS.latitude]}
        >
          <View style={styles.campusBadge}>
            <Text style={styles.campusTitle}>JCE CAMPUS</Text>
          </View>
        </MapLibreGL.PointAnnotation>

        {/* Verified Route Stop Pins (excluding Campus duplicate) */}
        {verifiedStops.map((stop) => (
          <MapLibreGL.PointAnnotation
            key={`stop-${selectedBusId}-${stop.order}`}
            id={`stop-${selectedBusId}-${stop.order}`}
            coordinate={[stop.longitude as number, stop.latitude as number]}
          >
            <View style={styles.stopPin}>
              <Text style={styles.stopPinText}>{stop.order}</Text>
            </View>
          </MapLibreGL.PointAnnotation>
        ))}

        {/* Student Private Local GPS Marker */}
        {studentCoords ? (
          <MapLibreGL.PointAnnotation
            id="student-local-marker"
            coordinate={[studentCoords.longitude, studentCoords.latitude]}
          >
            <View style={styles.studentOuter}>
              <View style={styles.studentInner} />
            </View>
          </MapLibreGL.PointAnnotation>
        ) : null}

        {/* Smooth 60fps OpenGL Fleet Bus Markers with Directional Heading (no circular surround) */}
        <MapLibreGL.ShapeSource
          id="student-buses-source"
          shape={busesGeoJson}
          onPress={(event) => {
            const tappedId = event.features?.[0]?.properties?.busId;
            if (typeof tappedId === 'string') {
              onSelectBus(tappedId);
            }
          }}
        >
          <MapLibreGL.SymbolLayer
            id="student-buses-icon"
            style={{
              iconImage: [
                'match',
                ['get', 'status'],
                'live',
                'bus-top-live',
                'stale',
                'bus-top-stale',
                'bus-top-offline',
              ],
              iconSize: [
                'case',
                ['==', ['get', 'isSelected'], 1],
                0.56,
                0.45,
              ],
              iconRotate: ['get', 'heading'],
              iconRotationAlignment: 'map',
              iconPitchAlignment: 'map',
              iconAllowOverlap: true,
              iconIgnorePlacement: true,
            }}
          />
          <MapLibreGL.SymbolLayer
            id="student-buses-label"
            style={{
              textField: ['get', 'label'],
              textFont: ['Noto Sans Bold'],
              textSize: 11,
              textOffset: [0, 2.3],
              textColor: JCE_COLORS.textPrimary,
              textHaloColor: JCE_COLORS.white,
              textHaloWidth: 2,
              textAllowOverlap: true,
              textIgnorePlacement: true,
            }}
          />
        </MapLibreGL.ShapeSource>
      </MapLibreGL.MapView>

      {/* Top Overlay Controls */}
      <View style={styles.topOverlay}>
        <View style={styles.locPill}>
          <View
            style={[
              styles.locDot,
              {
                backgroundColor: studentCoords
                  ? JCE_COLORS.live
                  : JCE_COLORS.offline,
              },
            ]}
          />
          <Text style={styles.locPillText}>
            {locationEnabled && studentCoords ? 'Location On' : 'Location Off'}
          </Text>
        </View>

        <TouchableOpacity
          onPress={onToggleFullScreen}
          style={styles.controlBtn}
        >
          <Text style={styles.controlBtnText}>
            {isFullScreen ? 'Exit Full Map' : 'Full Map'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Bottom Right Quick Focus & Optional Location Toggle */}
      <View style={styles.bottomControls}>
        <TouchableOpacity
          onPress={focusSelectedBus}
          style={[styles.controlBtn, followBus && styles.followBtnActive]}
        >
          <Text
            style={[
              styles.controlBtnText,
              followBus && styles.followBtnTextActive,
            ]}
          >
            {followBus ? 'Following' : 'Follow Bus'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={focusCampus} style={styles.controlBtn}>
          <Text style={styles.controlBtnText}>Campus</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={locationEnabled ? onDisableStudentLocation : focusStudent}
          style={locationEnabled ? styles.controlBtn : styles.myLocBtn}
        >
          <Text style={locationEnabled ? styles.controlBtnText : styles.myLocBtnText}>
            {locationEnabled ? 'Location Off' : 'Enable My Location'}
          </Text>
        </TouchableOpacity>
      </View>

      {mapError ? (
        <View style={styles.mapErrorBar}>
          <Text style={styles.mapErrorText}>
            Map tiles unavailable offline. Live telemetry still updates below.
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  shell: {
    height: 310,
    borderRadius: JCE_RADII.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    backgroundColor: '#E2E8F0',
  },
  shellFullScreen: {
    height: 540,
  },
  map: {
    flex: 1,
  },
  topOverlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  locPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: JCE_RADII.full,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
  },
  locDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  locPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
  },
  bottomControls: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    gap: 8,
  },
  controlBtn: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
  },
  controlBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  followBtnActive: {
    backgroundColor: JCE_COLORS.liveBg,
    borderColor: JCE_COLORS.live,
  },
  followBtnTextActive: {
    color: JCE_COLORS.liveText,
  },
  myLocBtn: {
    backgroundColor: JCE_COLORS.navy,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    borderWidth: 1,
    borderColor: JCE_COLORS.gold,
  },
  myLocBtnText: {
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
  campusTitle: {
    color: JCE_COLORS.gold,
    fontSize: 10,
    fontWeight: '800',
  },
  busMarker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: JCE_RADII.sm,
    borderWidth: 2,
  },
  busDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  busMarkerText: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  stopPin: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: JCE_COLORS.blue,
    borderWidth: 2,
    borderColor: JCE_COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopPinText: {
    color: JCE_COLORS.white,
    fontSize: 10,
    fontWeight: '800',
  },
  studentOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(37, 99, 235, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentInner: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: JCE_COLORS.blueLight,
    borderWidth: 2,
    borderColor: JCE_COLORS.white,
  },
  mapErrorBar: {
    position: 'absolute',
    bottom: 48,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(11, 23, 48, 0.9)',
    padding: 8,
    borderRadius: JCE_RADII.sm,
  },
  mapErrorText: {
    color: JCE_COLORS.white,
    fontSize: 11,
    textAlign: 'center',
  },
});
