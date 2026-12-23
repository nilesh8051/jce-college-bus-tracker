export type BusId = string;

export type BusFreshnessStatus = 'live' | 'stale' | 'offline';

export type StopCoordinatesStatus = 'verified' | 'unconfigured';

export interface RouteStop {
  order: number;
  name: string;
  latitude: number | null;
  longitude: number | null;
  coordinatesStatus: StopCoordinatesStatus;
}

export interface RouteDefinition {
  busId: BusId;
  routeName: string;
  stops: RouteStop[];
}

export interface BusConfig {
  id: BusId;
  name: string;
  route: string;
  driverName: string;
  vehicleNumber: string;
  active?: boolean;
}

export interface BusTelemetry {
  busId: BusId;
  name?: string;
  route?: string;
  driverName?: string;
  vehicleNumber?: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number | null;
  status: 'live' | 'offline' | string;
  active?: boolean;
  driverUid?: string;
  driverEmail?: string;
  indoorTest?: boolean;
  isOfflineSync?: boolean;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type TripDirection = 'to_campus' | 'from_campus';

export type DriverRegistrationStatus =
  | 'NOT_AUTHENTICATED'
  | 'CHECKING'
  | 'REGISTERED'
  | 'PENDING_APPROVAL'
  | 'REJECTED_DRIVER'
  | 'NOT_REGISTERED'
  | 'INACTIVE_DRIVER'
  | 'INVALID_MAPPING'
  | 'READ_ERROR';

export interface DriverProfile {
  uid: string;
  name: string;
  email: string;
  busId: BusId;
  route?: string;
  authorizedRoutes?: Record<string, boolean>;
  allowedDirections?: TripDirection[];
  phone?: string;
  licenseId?: string;
  vehicleNumber?: string;
  role: 'driver';
  active: boolean;
  approvalStatus?: ApprovalStatus;
  rejectionReason?: string;
  approvedBy?: string;
  approvedAt?: number;
  rejectedAt?: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface StudentProfile {
  uid: string;
  name: string;
  email: string;
  usn?: string;
  phone?: string;
  branch?: string;
  department?: string;
  semester?: string;
  photoUrl?: string;
  preferredBusId?: BusId;
  preferredStop?: string;
  alertEnabled?: boolean;
  alertRadiusMeters?: number;
  role: 'student';
  active: boolean;
  approvalStatus?: ApprovalStatus;
  rejectionReason?: string;
  approvedBy?: string;
  approvedAt?: number;
  rejectedAt?: number;
  createdAt: number;
  updatedAt?: number;
}

export interface FeedbackEntry {
  id?: string;
  uid: string;
  name: string;
  email?: string;
  usn?: string;
  busId?: string;
  category: 'delay' | 'route' | 'app' | 'other';
  message: string;
  status: 'open' | 'resolved';
  resolvedBy?: string;
  resolvedAt?: number;
  createdAt: number;
}

export interface AdminProfile {
  uid: string;
  name: string;
  email: string;
  role: 'super_admin';
  active: boolean;
}

export interface TripRecord {
  tripId: string;
  busId: BusId;
  driverUid: string;
  driverEmail?: string;
  routeName?: string;
  direction?: TripDirection;
  startStopName?: string;
  startTime: number;
  endTime: number | null;
  durationMs: number;
  distanceKm: number;
  maxSpeedKmh: number;
  pointsUploaded: number;
  offlineSyncedCount: number;
  status: 'active' | 'completed';
}

export interface DailyBusAnalytics {
  date: string; // YYYY-MM-DD
  busId: BusId;
  tripCount: number;
  totalDistanceKm: number;
  totalDurationMs: number;
  maxSpeedKmh: number;
  lastTripAt: number;
}

export interface AuditLogEntry {
  id?: string;
  actorUid: string;
  actorEmail?: string;
  action: string;
  target: string;
  details?: string;
  timestamp: number;
}

export interface SystemConfig {
  appName: string;
  version: string;
  lastUpdated: number;
  maintenanceMode?: boolean;
  allowGuestStudentTracking?: boolean;
  announcement?: string;
  feedbackFormUrl?: string;
  liveThresholdMs?: number;
  staleThresholdMs?: number;
  adminContactEmail?: string;
  adminContactPhone?: string;
}

export interface GpsFixInput {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null; // m/s from device GPS
  heading: number | null;
  timestamp: number;
}

export interface QueuedGpsPoint {
  id: string;
  busId: BusId;
  tripId: string;
  driverUid: string;
  driverEmail: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  speedKmh: number;
  heading: number | null;
  timestamp: number;
  indoorTest: boolean;
}

export interface RushDrivingSettings {
  enabled: boolean;
  speedLimitKmh: number;
  cooldownSeconds: number;
  harshBrakeThresholdKmh?: number;
  suddenAccelThresholdKmh?: number;
  updatedAt?: number;
  updatedBy?: string;
}

export type RushAlertType = 'overspeed' | 'harsh_brake' | 'sudden_accel';

export interface RushDrivingAlert {
  id: string;
  busId: BusId;
  driverUid?: string;
  driverName: string;
  routeName?: string;
  speedKmh: number;
  limitKmh: number;
  alertType?: RushAlertType;
  lat: number | null;
  lng: number | null;
  timestamp: number;
  status: 'unread' | 'read';
}
