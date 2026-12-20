import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  buildAllBusRoutesMap,
  BusTelemetry,
  DriverProfile,
  JCE_CAMPUS_COORDS,
  RouteDefinition,
  RouteStop,
} from '@jce/common-services';
import {
  assignDriverToBus,
  createBusNode,
  deleteBusNode,
  deleteRouteNode,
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
  drivers: DriverProfile[];
  routesMap: Record<string, RouteDefinition>;
  onLogAction: (action: string, target: string, details?: string) => Promise<void>;
}

const ROW_HEIGHT_ESTIMATE = 66;

function sanitizeStops(stops: RouteStop[]): RouteStop[] {
  return stops.map((s, idx) => {
    const hasValid =
      typeof s.latitude === 'number' &&
      typeof s.longitude === 'number' &&
      !Number.isNaN(s.latitude) &&
      !Number.isNaN(s.longitude);
    return {
      order: idx + 1,
      name: String(s.name || `Stop ${idx + 1}`).trim(),
      latitude: hasValid ? Number(s.latitude) : null,
      longitude: hasValid ? Number(s.longitude) : null,
      coordinatesStatus: hasValid ? 'verified' : 'unconfigured',
    };
  });
}

export const FleetRoutesScreen: React.FC<FleetRoutesScreenProps> = ({
  buses,
  drivers,
  routesMap,
  onLogAction,
}) => {
  const [subTab, setSubTab] = useState<'buses' | 'routes'>('buses');
  const [editingBus, setEditingBus] = useState<{
    id: string;
    name: string;
    route: string;
    driverUid: string;
    driverName: string;
    vehicleNumber: string;
    active: boolean;
  } | null>(null);
  const [showRouteDropdown, setShowRouteDropdown] = useState(false);
  const [showDriverDropdown, setShowDriverDropdown] = useState(false);
  const [addingBus, setAddingBus] = useState<{
    id: string;
    name: string;
    vehicleNumber: string;
    routeName: string;
  } | null>(null);

  const [selectedRouteBusId, setSelectedRouteBusId] = useState(
    buses[0]?.busId || 'BUS_01'
  );
  const [newStopName, setNewStopName] = useState('');
  const [newStopLat, setNewStopLat] = useState('');
  const [newStopLng, setNewStopLng] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);

  const mergedRoutesMap = useMemo(() => {
    const busMap: Record<string, BusTelemetry> = {};
    buses.forEach((b) => {
      busMap[b.busId] = b;
    });
    return buildAllBusRoutesMap(busMap, routesMap);
  }, [buses, routesMap]);

  const currentRoute: RouteDefinition = mergedRoutesMap[selectedRouteBusId] || {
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

  const stopsRef = useRef<RouteStop[]>(currentRoute.stops);
  stopsRef.current = currentRoute.stops;

  const commitRouteStops = async (
    rawStops: RouteStop[],
    logActionName: string,
    logDetail: string,
    successMsg: string
  ) => {
    const cleanStops = sanitizeStops(rawStops);
    const cleanRouteName =
      currentRoute.routeName?.trim() ||
      buses.find((b) => b.busId === selectedRouteBusId)?.route ||
      'Route';

    setSaving(true);
    try {
      await upsertRoute({
        busId: selectedRouteBusId,
        routeName: cleanRouteName,
        stops: cleanStops,
      });
      await onLogAction(logActionName, selectedRouteBusId, logDetail);
      setFeedback(successMsg);
    } catch (err) {
      Alert.alert('Route Update Failed', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const reorderStops = async (fromIdx: number, toIdx: number) => {
    const list = [...stopsRef.current];
    if (
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= list.length ||
      toIdx >= list.length ||
      fromIdx === toIdx
    ) {
      return;
    }
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    await commitRouteStops(
      list,
      'ROUTE_STOPS_REORDERED',
      `Moved "${moved.name}" from #${fromIdx + 1} to #${toIdx + 1}`,
      `Moved "${moved.name}" to position #${toIdx + 1}.`
    );
  };

  const createStopDragHandlers = (index: number) =>
    useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder: () => true,
          onMoveShouldSetPanResponder: () => true,
          onPanResponderGrant: () => {
            setScrollEnabled(false);
            setDraggingIdx(index);
            setDropTargetIdx(index);
          },
          onPanResponderMove: (_evt, gesture) => {
            const total = stopsRef.current.length;
            const deltaSlots = Math.round(gesture.dy / ROW_HEIGHT_ESTIMATE);
            const nextIdx = Math.max(0, Math.min(total - 1, index + deltaSlots));
            setDropTargetIdx(nextIdx);
          },
          onPanResponderRelease: (_evt, gesture) => {
            const total = stopsRef.current.length;
            const deltaSlots = Math.round(gesture.dy / ROW_HEIGHT_ESTIMATE);
            const target = Math.max(0, Math.min(total - 1, index + deltaSlots));
            setScrollEnabled(true);
            setDraggingIdx(null);
            setDropTargetIdx(null);
            if (target !== index) {
              reorderStops(index, target);
            }
          },
          onPanResponderTerminate: () => {
            setScrollEnabled(true);
            setDraggingIdx(null);
            setDropTargetIdx(null);
          },
        }),
      [index, currentRoute.stops.length]
    );

  const routeOptions = useMemo(() => Object.values(mergedRoutesMap), [mergedRoutesMap]);
  const approvedDrivers = useMemo(
    () => drivers.filter((d) => d.approvalStatus !== 'rejected'),
    [drivers]
  );

  const handleSaveBus = async () => {
    if (!editingBus) return;
    const cleanId = editingBus.id.trim().toUpperCase().replace(/\s+/g, '_');
    if (!cleanId || !editingBus.route.trim()) {
      Alert.alert('Missing Selection', 'Please select a Route from the dropdown list.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        id: cleanId,
        name: editingBus.name.trim() || cleanId.replace('_', ' '),
        route: editingBus.route.trim(),
        driverName: editingBus.driverName.trim() || 'Assigned Driver',
        vehicleNumber: editingBus.vehicleNumber.trim() || 'Fixed Fleet Plate',
        active: editingBus.active,
      };
      await upsertBusMetadata(payload);
      if (editingBus.driverUid) {
        const pickedDriver = drivers.find((d) => d.uid === editingBus.driverUid);
        const mergedAuth = {
          ...(pickedDriver?.authorizedRoutes || {}),
          [cleanId]: true,
        };
        await assignDriverToBus(
          editingBus.driverUid,
          cleanId,
          payload.route,
          mergedAuth
        );
      }
      await onLogAction(
        'BUS_ASSIGNMENT_UPDATED',
        cleanId,
        `Route: ${payload.route}, Driver: ${payload.driverName}`
      );
      setEditingBus(null);
      setFeedback(`Updated live assignment for ${cleanId} (${payload.route}).`);
    } catch (err) {
      Alert.alert('Save Failed', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddNewBus = async () => {
    if (!addingBus) return;
    const cleanId = addingBus.id.trim().toUpperCase().replace(/\s+/g, '_');
    const cleanName = addingBus.name.trim() || cleanId.replace('_', ' ');
    const cleanRoute = addingBus.routeName.trim();
    const cleanPlate = addingBus.vehicleNumber.trim() || 'Pending';
    if (!cleanId || !cleanRoute) {
      Alert.alert('Required Fields', 'Bus ID (e.g. BUS_11) and Route Name are required.');
      return;
    }
    setSaving(true);
    try {
      await createBusNode({
        id: cleanId,
        name: cleanName,
        route: cleanRoute,
        driverName: 'Unassigned',
        vehicleNumber: cleanPlate,
        active: true,
      });
      await upsertRoute({
        busId: cleanId,
        routeName: cleanRoute,
        stops: [
          {
            order: 1,
            name: 'JAIN College Campus',
            latitude: JCE_CAMPUS_COORDS.latitude,
            longitude: JCE_CAMPUS_COORDS.longitude,
            coordinatesStatus: 'verified',
          },
        ],
      });
      await onLogAction('BUS_ADDED', cleanId, `${cleanName} (${cleanRoute})`);
      setAddingBus(null);
      setFeedback(`Added ${cleanId} (${cleanRoute}) live across all apps.`);
    } catch (err) {
      Alert.alert('Add Bus Failed', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveBus = (busId: string) => {
    Alert.alert(
      `Remove ${busId}?`,
      `This deletes ${busId} from /buses and its route from /routes. Students and drivers will update automatically.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove Bus',
          style: 'destructive',
          onPress: async () => {
            setSaving(true);
            try {
              await deleteBusNode(busId);
              await deleteRouteNode(busId).catch(() => {});
              await onLogAction('BUS_REMOVED', busId, 'Deleted bus & route');
              setEditingBus(null);
              setFeedback(`Removed ${busId} from fleet.`);
            } catch (err) {
              Alert.alert('Remove Failed', (err as Error).message);
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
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

  const handleAddStop = async () => {
    const cleanName = newStopName.trim();
    if (!cleanName) {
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
      name: cleanName,
      latitude: hasCoords ? latNum : null,
      longitude: hasCoords ? lngNum : null,
      coordinatesStatus: hasCoords ? 'verified' : 'unconfigured',
    };

    const nextStops = [...currentRoute.stops, newStop];
    await commitRouteStops(
      nextStops,
      'ROUTE_STOP_ADDED',
      cleanName,
      `Added "${cleanName}" to ${selectedRouteBusId}.`
    );
    setNewStopName('');
    setNewStopLat('');
    setNewStopLng('');
  };

  const handleDeleteStop = async (order: number) => {
    const nextStops = currentRoute.stops.filter((s) => s.order !== order);
    await commitRouteStops(
      nextStops,
      'ROUTE_STOP_REMOVED',
      `Stop #${order}`,
      `Removed stop #${order} from ${selectedRouteBusId}.`
    );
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

      <ScrollView
        scrollEnabled={scrollEnabled}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {feedback ? <ErrorBanner message={feedback} tone="warning" /> : null}

        {subTab === 'buses' ? (
          <>
            <ErrorBanner
              message="Manage the entire bus fleet here: add new buses, remove buses, or assign Registered Drivers and Routes."
              tone="warning"
            />
            <JceButton
              title="+ Add New Bus to Fleet"
              onPress={() =>
                setAddingBus({
                  id: `BUS_${String(buses.length + 1).padStart(2, '0')}`,
                  name: `Bus ${String(buses.length + 1).padStart(2, '0')}`,
                  vehicleNumber: '',
                  routeName: '',
                })
              }
              variant="primary"
            />

            {buses.map((bus) => {
              const isActive = bus.active !== false;
              const matchedDriver = drivers.find((d) => d.busId === bus.busId);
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
                        Driver: {matchedDriver?.name || bus.driverName || '--'} • Plate:{' '}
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
                          id: bus.busId,
                          name: bus.name || bus.busId,
                          route: bus.route || '',
                          driverUid: matchedDriver?.uid || '',
                          driverName: matchedDriver?.name || bus.driverName || '',
                          vehicleNumber: bus.vehicleNumber || '',
                          active: isActive,
                        })
                      }
                    >
                      <Text style={styles.smallBtnText}>Assign Driver &amp; Route</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={isActive ? styles.smallBtnDeactivate : styles.smallBtnApprove}
                      onPress={() => handleToggleBusActive(bus)}
                    >
                      <Text
                        style={
                          isActive
                            ? styles.smallBtnDeactivateText
                            : styles.smallBtnApproveText
                        }
                      >
                        {isActive ? 'Deactivate' : 'Reactivate'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallBtnDanger}
                      onPress={() => handleRemoveBus(bus.busId)}
                    >
                      <Text style={styles.smallBtnDangerText}>Remove</Text>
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
                {currentRoute.stops.length} pickup stops • Hold ≡ handle &amp; drag or use ▲▼ to reorder
              </Text>

              {currentRoute.stops.map((stop, idx) => (
                <DraggableStopRow
                  key={`${selectedRouteBusId}-${idx}-${stop.name}`}
                  stop={stop}
                  index={idx}
                  total={currentRoute.stops.length}
                  isDragging={draggingIdx === idx}
                  isDropTarget={
                    draggingIdx !== null &&
                    draggingIdx !== idx &&
                    dropTargetIdx === idx
                  }
                  createDragHandlers={createStopDragHandlers}
                  onMoveUp={() => reorderStops(idx, idx - 1)}
                  onMoveDown={() => reorderStops(idx, idx + 1)}
                  onDelete={() => handleDeleteStop(stop.order)}
                />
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

      {/* Fixed Bus Assignment Modal (Dropdowns Only — Zero Typing for Driver/Route) */}
      <Modal visible={Boolean(editingBus)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <ScrollView
            contentContainerStyle={{ justifyContent: 'center', flexGrow: 1, padding: JCE_SPACING.lg }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalCard}>
              <Text style={styles.busTitle}>
                Assign Driver &amp; Route • {editingBus?.id}
              </Text>

              <Text style={styles.label}>FIXED BUS &amp; VEHICLE PLATE (READ-ONLY)</Text>
              <View style={styles.readOnlyBox}>
                <Text style={styles.readOnlyMain}>
                  {editingBus?.name} ({editingBus?.id})
                </Text>
                <Text style={styles.readOnlySub}>
                  Vehicle Number: {editingBus?.vehicleNumber || 'Fixed Fleet Plate'}
                </Text>
              </View>

              <Text style={styles.label}>SELECT ROUTE (OPTION LIST)</Text>
              <TouchableOpacity
                style={styles.dropdownBox}
                onPress={() => setShowRouteDropdown(true)}
              >
                <Text style={styles.dropdownText}>
                  {editingBus?.route || 'Tap to choose Route...'}
                </Text>
                <Text style={styles.dropdownCaret}>▼</Text>
              </TouchableOpacity>

              <Text style={styles.label}>SELECT REGISTERED DRIVER (OPTION LIST)</Text>
              <TouchableOpacity
                style={styles.dropdownBox}
                onPress={() => setShowDriverDropdown(true)}
              >
                <Text style={styles.dropdownText}>
                  {editingBus?.driverName || 'Tap to choose Driver...'}
                </Text>
                <Text style={styles.dropdownCaret}>▼</Text>
              </TouchableOpacity>

              <View style={styles.btnRow}>
                <JceButton
                  title="Cancel"
                  onPress={() => setEditingBus(null)}
                  variant="outline"
                  style={{ flex: 1 }}
                />
                <JceButton
                  title="Save Assignment"
                  onPress={handleSaveBus}
                  loading={saving}
                  variant="primary"
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={showRouteDropdown} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { margin: 20 }]}>
            <Text style={styles.busTitle}>Choose Route Option</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {routeOptions.map((r) => (
                <TouchableOpacity
                  key={r.busId}
                  style={[
                    styles.optionRow,
                    editingBus?.route === r.routeName && styles.optionRowActive,
                  ]}
                  onPress={() => {
                    setEditingBus((p) => (p ? { ...p, route: r.routeName } : p));
                    setShowRouteDropdown(false);
                  }}
                >
                  <Text style={styles.optionTitle}>{r.routeName}</Text>
                  <Text style={styles.optionSub}>
                    Default: {r.busId} • {r.stops.length} stops
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <JceButton
              title="Close"
              onPress={() => setShowRouteDropdown(false)}
              variant="outline"
            />
          </View>
        </View>
      </Modal>

      <Modal visible={showDriverDropdown} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { margin: 20 }]}>
            <Text style={styles.busTitle}>Choose Registered Driver</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {approvedDrivers.length === 0 ? (
                <Text style={styles.meta}>
                  No registered drivers available yet. Approve or add a driver under Users first.
                </Text>
              ) : (
                approvedDrivers.map((d) => (
                  <TouchableOpacity
                    key={d.uid}
                    style={[
                      styles.optionRow,
                      editingBus?.driverUid === d.uid && styles.optionRowActive,
                    ]}
                    onPress={() => {
                      setEditingBus((p) =>
                        p
                          ? { ...p, driverUid: d.uid, driverName: d.name }
                          : p
                      );
                      setShowDriverDropdown(false);
                    }}
                  >
                    <Text style={styles.optionTitle}>
                      {d.name} ({d.approvalStatus === 'pending' ? 'Pending' : d.active ? 'Active' : 'Inactive'})
                    </Text>
                    <Text style={styles.optionSub}>
                      {d.email} • Current: {d.busId || 'Unassigned'}
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
            <JceButton
              title="Close"
              onPress={() => setShowDriverDropdown(false)}
              variant="outline"
            />
          </View>
        </View>
      </Modal>

      {/* Add New Bus Modal */}
      <Modal visible={Boolean(addingBus)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <ScrollView
            contentContainerStyle={{ justifyContent: 'center', flexGrow: 1, padding: JCE_SPACING.lg }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalCard}>
              <Text style={styles.busTitle}>Add New Bus to Fleet</Text>
              <Text style={styles.label}>BUS ID * (e.g. BUS_11)</Text>
              <TextInput
                style={styles.input}
                placeholder="BUS_11"
                autoCapitalize="characters"
                value={addingBus?.id || ''}
                onChangeText={(v) => setAddingBus((p) => (p ? { ...p, id: v } : p))}
              />
              <Text style={styles.label}>BUS DISPLAY NAME *</Text>
              <TextInput
                style={styles.input}
                placeholder="Bus 11"
                value={addingBus?.name || ''}
                onChangeText={(v) => setAddingBus((p) => (p ? { ...p, name: v } : p))}
              />
              <Text style={styles.label}>VEHICLE NUMBER</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. KA 22 C 1234"
                autoCapitalize="characters"
                value={addingBus?.vehicleNumber || ''}
                onChangeText={(v) => setAddingBus((p) => (p ? { ...p, vehicleNumber: v } : p))}
              />
              <Text style={styles.label}>ROUTE NAME *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Tilakwadi"
                value={addingBus?.routeName || ''}
                onChangeText={(v) => setAddingBus((p) => (p ? { ...p, routeName: v } : p))}
              />
              <View style={styles.btnRow}>
                <JceButton
                  title="Cancel"
                  onPress={() => setAddingBus(null)}
                  variant="outline"
                  style={{ flex: 1 }}
                />
                <JceButton
                  title="Create Bus"
                  onPress={handleAddNewBus}
                  loading={saving}
                  variant="primary"
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
};

interface DraggableStopRowProps {
  stop: RouteStop;
  index: number;
  total: number;
  isDragging: boolean;
  isDropTarget: boolean;
  createDragHandlers: (idx: number) => ReturnType<typeof PanResponder.create>;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}

const DraggableStopRow: React.FC<DraggableStopRowProps> = ({
  stop,
  index,
  total,
  isDragging,
  isDropTarget,
  createDragHandlers,
  onMoveUp,
  onMoveDown,
  onDelete,
}) => {
  const pan = createDragHandlers(index);
  return (
    <View
      style={[
        styles.stopRow,
        isDragging && styles.stopRowDragging,
        isDropTarget && styles.stopRowDropTarget,
      ]}
    >
      <View {...pan.panHandlers} style={styles.dragHandle}>
        <Text style={styles.dragHandleText}>≡</Text>
      </View>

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

      <View style={styles.stopActions}>
        <TouchableOpacity
          disabled={index === 0}
          onPress={onMoveUp}
          style={[styles.orderBtn, index === 0 && { opacity: 0.35 }]}
        >
          <Text style={styles.orderBtnText}>▲</Text>
        </TouchableOpacity>
        <TouchableOpacity
          disabled={index === total - 1}
          onPress={onMoveDown}
          style={[styles.orderBtn, index === total - 1 && { opacity: 0.35 }]}
        >
          <Text style={styles.orderBtnText}>▼</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onDelete} style={styles.removeStopBtn}>
          <Text style={styles.removeStopText}>Remove</Text>
        </TouchableOpacity>
      </View>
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
    fontSize: 15,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  routeLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: JCE_COLORS.blue,
  },
  meta: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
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
  smallBtnDeactivate: {
    flex: 1,
    backgroundColor: '#F97316',
    borderWidth: 1,
    borderColor: '#EA580C',
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
  },
  smallBtnDeactivateText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.white,
  },
  smallBtnApprove: {
    flex: 1,
    backgroundColor: JCE_COLORS.liveBg,
    borderWidth: 1,
    borderColor: JCE_COLORS.live,
    paddingVertical: 8,
    borderRadius: JCE_RADII.sm,
    alignItems: 'center',
  },
  smallBtnApproveText: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.liveText,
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
    paddingHorizontal: 6,
    borderRadius: JCE_RADII.sm,
    borderBottomWidth: 1,
    borderBottomColor: JCE_COLORS.borderLight,
    gap: 8,
  },
  stopRowDragging: {
    backgroundColor: JCE_COLORS.goldLight,
    borderColor: JCE_COLORS.gold,
    borderWidth: 1,
  },
  stopRowDropTarget: {
    backgroundColor: JCE_COLORS.blueSubtle,
    borderColor: JCE_COLORS.blue,
    borderWidth: 1.5,
  },
  dragHandle: {
    width: 30,
    height: 36,
    borderRadius: JCE_RADII.sm,
    backgroundColor: JCE_COLORS.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragHandleText: {
    fontSize: 18,
    fontWeight: '800',
    color: JCE_COLORS.navy,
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
  stopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  orderBtn: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: JCE_RADII.sm,
    backgroundColor: JCE_COLORS.bgSubtle,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
  },
  orderBtnText: {
    fontSize: 10,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  removeStopBtn: {
    paddingHorizontal: 8,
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
  },
  modalCard: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.lg,
    gap: 8,
  },
  readOnlyBox: {
    backgroundColor: JCE_COLORS.bgSubtle,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    padding: 10,
  },
  readOnlyMain: {
    fontSize: 14,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  readOnlySub: {
    fontSize: 12,
    color: JCE_COLORS.textMuted,
    marginTop: 2,
  },
  dropdownBox: {
    minHeight: 44,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderStrong,
    backgroundColor: JCE_COLORS.bgPage,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownText: {
    fontSize: 14,
    fontWeight: '700',
    color: JCE_COLORS.textPrimary,
  },
  dropdownCaret: {
    fontSize: 12,
    fontWeight: '800',
    color: JCE_COLORS.blue,
  },
  optionRow: {
    padding: 12,
    borderRadius: JCE_RADII.md,
    borderWidth: 1,
    borderColor: JCE_COLORS.borderLight,
    backgroundColor: JCE_COLORS.bgPage,
    marginBottom: 8,
  },
  optionRowActive: {
    borderColor: JCE_COLORS.blue,
    backgroundColor: JCE_COLORS.blueSubtle,
  },
  optionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: JCE_COLORS.navy,
  },
  optionSub: {
    fontSize: 11,
    color: JCE_COLORS.textMuted,
    marginTop: 2,
  },
});
