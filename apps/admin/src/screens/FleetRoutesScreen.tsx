import React, { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  BusTelemetry,
  JCE_CAMPUS_COORDS,
  RouteDefinition,
  RouteStop,
} from '@jce/common-services';
import {
  createBusNode,
  deleteBusNode,
  setBusActiveState,
  upsertBusMetadata,
  upsertRoute,
} from '@jce/firebase';
import {
  ErrorBanner,
  JCE_COLORS,
  JCE_RADII,
  JCE_SPACING,
  JceButton,
} from '@jce/shared-ui';

interface FleetRoutesScreenProps {
  buses: BusTelemetry[];
  routesMap: Record<string, RouteDefinition>;
  onLogAction: (action: string, target: string, details?: string) => Promise<void>;
}

export const FleetRoutesScreen: React.FC<FleetRoutesScreenProps> = ({
  buses,
  routesMap,
  onLogAction,
}) => {
  const [subTab, setSubTab] = useState<'buses' | 'routes'>('buses');
  const [editingBus, setEditingBus] = useState<{
    isNew: boolean;
    id: string;
    name: string;
    route: string;
    driverName: string;
    vehicleNumber: string;
    active: boolean;
  } | null>(null);

  const [selectedRouteBusId, setSelectedRouteBusId] = useState(
    buses[0]?.busId || 'BUS_01'
  );
  const [newStopName, setNewStopName] = useState('');
  const [newStopLat, setNewStopLat] = useState('');
  const [newStopLng, setNewStopLng] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const currentRoute: RouteDefinition = routesMap[selectedRouteBusId] || {
    busId: selectedRouteBusId,
    routeName:
      buses.find((b) => b.busId === selectedRouteBusId)?.route || 'Route',
    stops: [
      {
        order: 1,
        name: 'JAIN College Campus',
        latitude: JCE_CAMPUS_COORDS.latitude,
        longitude: JCE_CAMPUS_COORDS.longitude,
        coordinatesStatus: 'verified',
      },
    ],
  };

  const handleSaveBus = async () => {
    if (!editingBus) return;
    const cleanId = editingBus.id.trim().toUpperCase().replace(/\s+/g, '_');
    if (!cleanId || !editingBus.name.trim() || !editingBus.route.trim()) {
      Alert.alert('Missing Fields', 'Bus ID, Name, and Route are required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        id: cleanId,
        name: editingBus.name.trim(),
        route: editingBus.route.trim(),
        driverName: editingBus.driverName.trim() || 'Assigned Driver',
        vehicleNumber: editingBus.vehicleNumber.trim() || 'Pending',
        active: editingBus.active,
      };
      if (editingBus.isNew) {
        await createBusNode(payload);
        await onLogAction('BUS_CREATED', cleanId, `Route: ${payload.route}`);
      } else {
        await upsertBusMetadata(payload);
        await onLogAction('BUS_UPDATED', cleanId, `Plate: ${payload.vehicleNumber}`);
      }
      setEditingBus(null);
      setFeedback(`Saved ${cleanId} successfully.`);
    } catch (err) {
      Alert.alert('Save Failed', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBusActive = async (bus: BusTelemetry) => {
    try {
      const nextActive = bus.active === false;
      await setBusActiveState(bus.busId, nextActive);
      await onLogAction(
        nextActive ? 'BUS_ACTIVATED' : 'BUS_DEACTIVATED',
        bus.busId
      );
      setFeedback(
        `${bus.busId} ${nextActive ? 'reactivated' : 'deactivated'}.`
      );
    } catch (err) {
      Alert.alert('Update Failed', (err as Error).message);
    }
  };

  const handleRemoveBus = (bus: BusTelemetry) => {
    Alert.alert(
      'Remove Bus?',
      `Permanently remove ${bus.name || bus.busId} (${bus.busId}) from Firebase fleet tracking?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove Bus',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteBusNode(bus.busId);
              await onLogAction('BUS_REMOVED', bus.busId, bus.route || '');
              setFeedback(`Removed ${bus.busId} from fleet.`);
            } catch (err) {
              Alert.alert('Remove Failed', (err as Error).message);
            }
          },
        },
      ]
    );
  };

  const handleAddStop = async () => {
    if (!newStopName.trim()) {
      Alert.alert('Stop Name Required', 'Enter a pickup stop name.');
      return;
    }

    const latNum = newStopLat.trim() ? Number(newStopLat.trim()) : null;
    const lngNum = newStopLng.trim() ? Number(newStopLng.trim()) : null;
    const hasCoords =
      latNum !== null &&
      lngNum !== null &&
      !Number.isNaN(latNum) &&
      !Number.isNaN(lngNum);

    const newStop: RouteStop = {
      order: currentRoute.stops.length + 1,
      name: newStopName.trim(),
      latitude: hasCoords ? latNum : null,
      longitude: hasCoords ? lngNum : null,
      coordinatesStatus: hasCoords ? 'verified' : 'unconfigured',
    };

    const nextStops = [...currentRoute.stops, newStop].map((s, idx) => ({
      ...s,
      order: idx + 1,
    }));

    setSaving(true);
    try {
      await upsertRoute({ ...currentRoute, stops: nextStops });
      await onLogAction('ROUTE_STOP_ADDED', selectedRouteBusId, newStop.name);
      setNewStopName('');
      setNewStopLat('');
      setNewStopLng('');
      setFeedback(`Added "${newStop.name}" to ${selectedRouteBusId}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStop = async (order: number) => {
    const nextStops = currentRoute.stops
      .filter((s) => s.order !== order)
      .map((s, idx) => ({ ...s, order: idx + 1 }));
    await upsertRoute({ ...currentRoute, stops: nextStops });
    await onLogAction('ROUTE_STOP_REMOVED', selectedRouteBusId, `Stop #${order}`);
  };

  return (
    <View style={styles.root}>
      <View style={styles.subTabs}>
        <TouchableOpacity
          style={[styles.subTab, subTab === 'buses' && styles.subTabActive]}
          onPress={() => setSubTab('buses')}
        >
          <Text
            style={[
              styles.subTabText,
              subTab === 'buses' && styles.subTabTextActive,
            ]}
          >
            Buses ({buses.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.subTab, subTab === 'routes' && styles.subTabActive]}
          onPress={() => setSubTab('routes')}
        >
          <Text
            style={[
              styles.subTabText,
              subTab === 'routes' && styles.subTabTextActive,
            ]}
          >
            Routes &amp; Stops
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {feedback ? <ErrorBanner message={feedback} tone="warning" /> : null}

        {subTab === 'buses' ? (
          <>
            <JceButton
              title="+ Add New Bus"
              onPress={() =>
                setEditingBus({
                  isNew: true,
                  id: `BUS_${String(buses.length + 1).padStart(2, '0')}`,
                  name: `Bus ${buses.length + 1}`,
                  route: '',
                  driverName: '',
                  vehicleNumber: '',
                  active: true,
                })
              }
              variant="primary"
            />

            {buses.map((bus) => {
              const isActive = bus.active !== false;
              return (
                <View key={bus.busId} style={styles.card}>
                  <View style={styles.rowTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.busTitle}>
                        {bus.name || bus.busId} ({bus.busId})
                      </Text>
                      <Text style={styles.routeLabel}>
                        Route: {bus.route || 'Unassigned'}
                      </Text>
                      <Text style={styles.meta}>
                        Driver: {bus.driverName || '--'} • Plate:{' '}
                        {bus.vehicleNumber || '--'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.stateBadge,
                        {
                          backgroundColor: isActive
                            ? JCE_COLORS.liveBg
                            : JCE_COLORS.offlineBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.stateText,
                          {
                            color: isActive
                              ? JCE_COLORS.liveText
                              : JCE_COLORS.offlineText,
                          },
                        ]}
                      >
                        {isActive ? 'ACTIVE' : 'DISABLED'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.btnRow}>
                    <TouchableOpacity
                      style={styles.smallBtn}
                      onPress={() =>
                        setEditingBus({
                          isNew: false,
                          id: bus.busId,
                          name: bus.name || bus.busId,
                          route: bus.route || '',
                          driverName: bus.driverName || '',
                          vehicleNumber: bus.vehicleNumber || '',
                          active: isActive,
                        })
                      }
                    >
                      <Text style={styles.smallBtnText}>Edit Bus</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallBtnDanger}
                      onPress={() => handleToggleBusActive(bus)}
                    >
                      <Text style={styles.smallBtnDangerText}>
                        {isActive ? 'Deactivate' : 'Reactivate'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallBtnRemove}
                      onPress={() => handleRemoveBus(bus)}
                    >
                      <Text style={styles.smallBtnRemoveText}>Remove Bus</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </>
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {buses.map((b) => {
                const active = selectedRouteBusId === b.busId;
                return (
                  <TouchableOpacity
                    key={b.busId}
                    onPress={() => setSelectedRouteBusId(b.busId)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {b.busId.replace('_', ' ')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.card}>
              <Text style={styles.busTitle}>
                {selectedRouteBusId} • {currentRoute.routeName}
              </Text>
              <Text style={styles.meta}>
                {currentRoute.stops.length} pickup stops configured
              </Text>

              {currentRoute.stops.map((stop) => (
                <View key={`${selectedRouteBusId}-${stop.order}`} style={styles.stopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.stopName}>
                      {stop.order}. {stop.name}
                    </Text>
                    <Text style={styles.stopCoords}>
                      {stop.coordinatesStatus === 'verified'
                        ? `Verified (${stop.latitude?.toFixed(4)}, ${stop.longitude?.toFixed(4)})`
                        : 'Coordinates unconfigured'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleDeleteStop(stop.order)}
                    style={styles.removeStopBtn}
                  >
                    <Text style={styles.removeStopText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ))}

              <View style={styles.addStopBox}>
                <Text style={styles.label}>ADD PICKUP STOP</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Stop name (e.g. Peeranwadi)"
                  value={newStopName}
                  onChangeText={setNewStopName}
                />
                <View style={styles.coordsRow}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="Latitude (optional)"
                    keyboardType="numeric"
                    value={newStopLat}
                    onChangeText={setNewStopLat}
                  />
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="Longitude (optional)"
                    keyboardType="numeric"
                    value={newStopLng}
                    onChangeText={setNewStopLng}
                  />
                </View>
                <JceButton
                  title="Add Stop to Route"
                  onPress={handleAddStop}
                  loading={saving}
                  variant="primary"
                />
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {/* Bus Add/Edit Modal */}
      <Modal visible={Boolean(editingBus)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.busTitle}>
              {editingBus?.isNew ? 'Add New Bus' : `Edit ${editingBus?.id}`}
            </Text>

            {editingBus?.isNew ? (
              <>
                <Text style={styles.label}>BUS ID</Text>
                <TextInput
                  style={styles.input}
                  value={editingBus.id}
                  autoCapitalize="characters"
                  onChangeText={(v) =>
                    setEditingBus((p) => (p ? { ...p, id: v } : p))
                  }
                />
              </>
            ) : null}

            <Text style={styles.label}>BUS NAME</Text>
            <TextInput
              style={styles.input}
              value={editingBus?.name || ''}
              onChangeText={(v) =>
                setEditingBus((p) => (p ? { ...p, name: v } : p))
              }
            />

            <Text style={styles.label}>ROUTE NAME</Text>
            <TextInput
              style={styles.input}
              value={editingBus?.route || ''}
              onChangeText={(v) =>
                setEditingBus((p) => (p ? { ...p, route: v } : p))
              }
            />

            <Text style={styles.label}>ASSIGNED DRIVER NAME</Text>
            <TextInput
              style={styles.input}
              value={editingBus?.driverName || ''}
              onChangeText={(v) =>
                setEditingBus((p) => (p ? { ...p, driverName: v } : p))
              }
            />

            <Text style={styles.label}>VEHICLE NUMBER</Text>
            <TextInput
              style={styles.input}
              value={editingBus?.vehicleNumber || ''}
              onChangeText={(v) =>
                setEditingBus((p) => (p ? { ...p, vehicleNumber: v } : p))
              }
            />

            <View style={styles.btnRow}>
              <JceButton
                title="Cancel"
                onPress={() => setEditingBus(null)}
                variant="outline"
                style={{ flex: 1 }}
              />
              <JceButton
                title="Save Bus"
                onPress={handleSaveBus}
                loading={saving}
                variant="primary"
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.bgPage,
  },
  subTabs: {
    flexDirection: 'row',
    backgroundColor: JCE_COLORS.white,
    padding: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: JCE_COLORS.borderLight,
  },
  subTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: JCE_RADII.md,
    backgroundColor: JCE_COLORS.bgSubtle,
  },
  subTabActive: {
    backgroundColor: JCE_COLORS.navy,
  },
  subTabText: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.textSecondary,
  },
  subTabTextActive: {
    color: JCE_COLORS.gold,
  },
  content: {
    padding: JCE_SPACING.lg,
    gap: 12,
    paddingBottom: 28,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.lg,
    padding: JCE_SPACING.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    gap: 10,
  },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  busTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  routeLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.blue,
    marginTop: 2,
  },
  meta: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
    marginTop: 2,
  },
  stateBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: JCE_RADII.full,
  },
  stateText: {
    fontSize: 10,
    fontWeight: '800',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smallBtn: {
    flex: 1,
    backgroundColor: JCE_COLORS.blueSubtle,
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.blue,
  },
  smallBtnDanger: {
    flex: 1,
    backgroundColor: JCE_COLORS.dangerBg,
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
  },
  smallBtnDangerText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.dangerText,
  },
  smallBtnRemove: {
    flex: 1,
    backgroundColor: JCE_COLORS.danger,
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
  },
  smallBtnRemoveText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  chipsRow: {
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: JCE_RADII.full,
    backgroundColor: JCE_COLORS.white,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
  },
  chipActive: {
    backgroundColor: JCE_COLORS.navy,
    borderColor: JCE_COLORS.navy,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: JCE_COLORS.textSecondary,
  },
  chipTextActive: {
    color: JCE_COLORS.gold,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: JCE_COLORS.borderLight,
  },
  stopName: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
  },
  stopCoords: {
    fontSize: 11,
    color: JCE_COLORS.textMuted,
  },
  removeStopBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: JCE_COLORS.dangerBg,
    borderRadius: JCE_RADII.sm,
  },
  removeStopText: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.dangerText,
  },
  addStopBox: {
    marginTop: 6,
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: JCE_COLORS.borderStrong,
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: JCE_COLORS.textSecondary,
  },
  input: {
    minHeight: 42,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    backgroundColor: JCE_COLORS.bgPage,
    paddingHorizontal: 10,
    fontSize: 14,
    color: JCE_COLORS.textPrimary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 14, 30, 0.6)',
    justifyContent: 'center',
    padding: JCE_SPACING.lg,
  },
  modalCard: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    gap: 8,
  },
});
