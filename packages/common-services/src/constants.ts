import { BusConfig, RouteDefinition } from './types';

export const JCE_CAMPUS_COORDS = {
  latitude: 15.796169,
  longitude: 74.473989,
} as const;

export const JCE_BRANCHES = [
  'CSE',
  'ECE',
  'EEE',
  'AIML',
  'ME',
  'CIVIL',
  'MBA',
  'MCA',
] as const;

export const JCE_SEMESTERS = [
  '1st',
  '2nd',
  '3rd',
  '4th',
  '5th',
  '6th',
  '7th',
  '8th',
] as const;

export const DEFAULT_MAP_CENTER: [number, number] = [
  JCE_CAMPUS_COORDS.longitude,
  JCE_CAMPUS_COORDS.latitude,
]; // [lng, lat] for MapLibre GL

export const DEFAULT_MAP_ZOOM = 13.5;

export const GPS_THRESHOLDS = {
  MIN_UPDATE_INTERVAL_MS: 2500,
  TARGET_UPDATE_INTERVAL_MS: 3000,
  MAX_ACCURACY_PRODUCTION_M: 60,
  MAX_ACCURACY_TEST_M: 500,
  DISTANCE_DELTA_MIN_M: 2,
  HEARTBEAT_INTERVAL_MS: 3000,
  MAX_PLAUSIBLE_SPEED_KMH: 160,
} as const;

export const FRESHNESS_THRESHOLDS = {
  STATUS_LIVE_THRESHOLD_MS: 30000,
  STATUS_STALE_THRESHOLD_MS: 120000,
} as const;

export const INITIAL_BUSES: BusConfig[] = [
  { id: 'BUS_01', name: 'Bus 01', route: 'Mahantesh Nagar', driverName: 'Balu', vehicleNumber: 'KA 22 AA (incomplete)', active: true },
  { id: 'BUS_02', name: 'Bus 02', route: 'CBT', driverName: 'Shridhar', vehicleNumber: 'KA 22 C 3082', active: true },
  { id: 'BUS_03', name: 'Bus 03', route: 'Ganeshpur', driverName: 'Rohit', vehicleNumber: 'KA 22 C 2811', active: true },
  { id: 'BUS_04', name: 'Bus 04', route: 'APMC', driverName: 'Bharat', vehicleNumber: 'KA 17 C 1801', active: true },
  { id: 'BUS_05', name: 'Bus 05', route: 'Vadagaon', driverName: 'Maruti', vehicleNumber: 'KA 22 B 9236', active: true },
  { id: 'BUS_06', name: 'Bus 06', route: 'Kapileshwar', driverName: 'Atul', vehicleNumber: 'KA 22 AA 8993', active: true },
  { id: 'BUS_07', name: 'Bus 07', route: 'Angol', driverName: 'Nagaraj', vehicleNumber: 'KA 22 C 0904', active: true },
  { id: 'BUS_08', name: 'Bus 08', route: 'R.C. Nagar', driverName: 'Manju', vehicleNumber: 'KA 22 AA 5188', active: true },
  { id: 'BUS_09', name: 'Bus 09', route: 'Virat Hotel', driverName: 'Rudrayya', vehicleNumber: 'KA 22 C 0902', active: true },
  { id: 'BUS_10', name: 'Bus 10', route: 'Machhe', driverName: 'Arjun', vehicleNumber: 'KA 22 C 6519', active: true },
];

const campusEndStop = (order: number) => ({
  order,
  name: 'JAIN College Campus',
  latitude: JCE_CAMPUS_COORDS.latitude,
  longitude: JCE_CAMPUS_COORDS.longitude,
  coordinatesStatus: 'verified' as const,
});

const unconfiguredStop = (order: number, name: string) => ({
  order,
  name,
  latitude: null,
  longitude: null,
  coordinatesStatus: 'unconfigured' as const,
});

export const INITIAL_ROUTES: Record<string, RouteDefinition> = {
  BUS_01: {
    busId: 'BUS_01',
    routeName: 'Mahantesh Nagar',
    stops: [
      unconfiguredStop(1, 'Ramdev Hotel'),
      unconfiguredStop(2, 'Shreenagar Garden (Double Road)'),
      unconfiguredStop(3, 'Vantamure Sai Mandir'),
      unconfiguredStop(4, 'More'),
      unconfiguredStop(5, 'Nandini Dairy'),
      unconfiguredStop(6, 'Sidnal Cross'),
      unconfiguredStop(7, 'Karnataka Circle'),
      unconfiguredStop(8, 'Supriya Hotel'),
      unconfiguredStop(9, 'Killa'),
      unconfiguredStop(10, 'RTO'),
      unconfiguredStop(11, 'Chanamma Circle'),
      unconfiguredStop(12, 'College Road'),
      unconfiguredStop(13, 'Bogarwes Circle'),
      unconfiguredStop(14, 'Station Circle'),
      unconfiguredStop(15, '1st Railway Gate'),
      unconfiguredStop(16, '2nd Railway Gate'),
      unconfiguredStop(17, '3rd Railway Gate'),
      unconfiguredStop(18, 'Peeranwadi'),
      campusEndStop(19),
    ],
  },
  BUS_02: {
    busId: 'BUS_02',
    routeName: 'CBT',
    stops: [
      unconfiguredStop(1, 'C B T'),
      unconfiguredStop(2, 'Killa Circle'),
      unconfiguredStop(3, 'R T O Circle'),
      unconfiguredStop(4, 'Chanamma Circle'),
      unconfiguredStop(5, 'College Road'),
      unconfiguredStop(6, 'Bogarwes Circle'),
      unconfiguredStop(7, 'Fish Market'),
      unconfiguredStop(8, 'Station Circle'),
      unconfiguredStop(9, '1st Railway Gate'),
      unconfiguredStop(10, '2nd Railway Gate'),
      unconfiguredStop(11, '3rd Railway Gate'),
      unconfiguredStop(12, 'Peeranwadi'),
      campusEndStop(13),
    ],
  },
  BUS_03: {
    busId: 'BUS_03',
    routeName: 'Ganeshpur',
    stops: [
      unconfiguredStop(1, 'Ganeshpur (More)'),
      unconfiguredStop(2, 'Vinayka Nagar'),
      unconfiguredStop(3, 'Ganapathi Temple'),
      unconfiguredStop(4, 'Hanuman Nagar Circle'),
      unconfiguredStop(5, 'Chanamma Circle'),
      unconfiguredStop(6, 'College Road'),
      unconfiguredStop(7, 'Bogarves'),
      unconfiguredStop(8, 'Station Circle'),
      unconfiguredStop(9, '1st Railway Gate'),
      unconfiguredStop(10, '2nd Railway Gate'),
      unconfiguredStop(11, '3rd Railway Gate'),
      unconfiguredStop(12, 'Peeranwadi'),
      campusEndStop(13),
    ],
  },
  BUS_04: {
    busId: 'BUS_04',
    routeName: 'APMC',
    stops: [
      unconfiguredStop(1, 'Sadashiv Nagar'),
      unconfiguredStop(2, 'Lakshmi Complex'),
      unconfiguredStop(3, 'Ayodhya Nagar Cross'),
      unconfiguredStop(4, 'APMC Cross'),
      unconfiguredStop(5, 'Azam Nagar Cross'),
      unconfiguredStop(6, 'Chanamma Circle'),
      unconfiguredStop(7, 'College Road'),
      unconfiguredStop(8, 'Bogarwes'),
      unconfiguredStop(9, 'Fish Market'),
      unconfiguredStop(10, 'Station Circle'),
      unconfiguredStop(11, '1st Railway Gate'),
      unconfiguredStop(12, '2nd Railway Gate'),
      unconfiguredStop(13, '3rd Railway Gate'),
      unconfiguredStop(14, 'Peeranwadi'),
      campusEndStop(15),
    ],
  },
  BUS_05: {
    busId: 'BUS_05',
    routeName: 'Vadagaon',
    stops: [
      unconfiguredStop(1, 'Goavas (Dak Bungalow)'),
      unconfiguredStop(2, 'Suraj Cold Drinks'),
      unconfiguredStop(3, 'Nath Pai Circle'),
      unconfiguredStop(4, 'Vadgoan'),
      unconfiguredStop(5, 'Gomtesh High School'),
      unconfiguredStop(6, 'Gogte College'),
      unconfiguredStop(7, 'R P D Cross'),
      unconfiguredStop(8, '3rd Gate'),
      unconfiguredStop(9, 'Bemco Stop'),
      unconfiguredStop(10, 'Peeranwadi'),
      campusEndStop(11),
    ],
  },
  BUS_06: {
    busId: 'BUS_06',
    routeName: 'Kapileshwar',
    stops: [
      unconfiguredStop(1, 'Kapileshwar Temple'),
      unconfiguredStop(2, 'Shivaji Garden'),
      unconfiguredStop(3, 'Goavas'),
      unconfiguredStop(4, 'RPD'),
      unconfiguredStop(5, '3rd Railway Gate'),
      unconfiguredStop(6, 'Peeranwadi'),
      campusEndStop(7),
    ],
  },
  BUS_07: {
    busId: 'BUS_07',
    routeName: 'Angol',
    stops: [
      unconfiguredStop(1, 'Marathi School'),
      unconfiguredStop(2, 'Bhagya Nagar Cross'),
      unconfiguredStop(3, 'Harimandir'),
      unconfiguredStop(4, '3rd Gate'),
      unconfiguredStop(5, 'Bemco Stop'),
      unconfiguredStop(6, 'Majagaon Cross'),
      unconfiguredStop(7, 'Khadarwadi'),
      unconfiguredStop(8, 'Peeranwadi'),
      campusEndStop(9),
    ],
  },
  BUS_08: {
    busId: 'BUS_08',
    routeName: 'R.C. Nagar',
    stops: [
      unconfiguredStop(1, 'Narayan Hotel'),
      unconfiguredStop(2, 'SBI'),
      unconfiguredStop(3, 'Madoli Road'),
      unconfiguredStop(4, 'Park'),
      unconfiguredStop(5, '2nd Gate'),
      unconfiguredStop(6, '3rd Gate'),
      unconfiguredStop(7, 'Bemco Stop'),
      unconfiguredStop(8, 'Majagaon'),
      unconfiguredStop(9, 'Khadarwadi'),
      unconfiguredStop(10, 'Peeranwadi'),
      campusEndStop(11),
    ],
  },
  BUS_09: {
    busId: 'BUS_09',
    routeName: 'Virat Hotel',
    stops: [
      unconfiguredStop(1, 'Virat Hotel'),
      unconfiguredStop(2, 'Bemco Cross'),
      unconfiguredStop(3, 'Majagaon Cross'),
      unconfiguredStop(4, 'Khadarwadi Cross'),
      unconfiguredStop(5, 'Peeranwadi'),
      campusEndStop(6),
    ],
  },
  BUS_10: {
    busId: 'BUS_10',
    routeName: 'Machhe',
    stops: [
      unconfiguredStop(1, 'Sai Garage'),
      unconfiguredStop(2, 'Machhe Hostel'),
      unconfiguredStop(3, 'Majagaon Cross'),
      unconfiguredStop(4, 'Khadarwadi'),
      unconfiguredStop(5, 'Peeranwadi'),
      campusEndStop(6),
    ],
  },
};
